import { Video, Category, WatchHistoryItem } from '../types';
import { fetchVideosByCategory, searchVideos } from '../api/youtube';
import { fetchSubscriptionsFeed } from '../api/youtubeAuthenticated';
import { isEligibleHomeFeedVideo, classifyVideo } from './contentClassifier';

// In-memory candidate pool cache with 10-minute expiry to preserve API quota
interface CategoryPoolCache {
  timestamp: number;
  videos: Video[];
}

const categoryCache = new Map<Category, CategoryPoolCache>();
const CATEGORY_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

const similarContentCache = new Map<string, { timestamp: number; videos: Video[] }>();
const SIMILAR_CACHE_TTL = 15 * 60 * 1000; // 15 minutes

/**
 * Fetch candidate videos for a category with aggressive quota protection and caching.
 */
export async function fetchCategoryCandidates(
  category: Category,
  forceRefresh = false
): Promise<Video[]> {
  const now = Date.now();
  const cached = categoryCache.get(category);

  if (!forceRefresh && cached && now - cached.timestamp < CATEGORY_CACHE_TTL) {
    return cached.videos;
  }

  try {
    const result = await fetchVideosByCategory(category);
    const valid = result.videos || [];
    categoryCache.set(category, { timestamp: now, videos: valid });
    return valid;
  } catch (err) {
    console.warn(`[DiscoveryEngine] Error fetching category ${category}:`, err);
    return cached?.videos || [];
  }
}

/**
 * Gather candidate videos across multiple categories in parallel.
 */
export async function gatherCategoryPools(
  categories: Category[],
  forceRefresh = false
): Promise<Record<Category, Video[]>> {
  const results: Partial<Record<Category, Video[]>> = {};

  await Promise.all(
    categories.map(async (cat) => {
      const vids = await fetchCategoryCandidates(cat, forceRefresh);
      results[cat] = vids;
    })
  );

  return results as Record<Category, Video[]>;
}

/**
 * Fetch latest uploads from user's subscribed channels if authenticated.
 */
export async function fetchSubscribedUploads(isAuthenticated: boolean): Promise<Video[]> {
  if (!isAuthenticated) return [];

  try {
    const data = await fetchSubscriptionsFeed(false);
    return data.videos || [];
  } catch (err) {
    console.warn('[DiscoveryEngine] Subscriptions feed fetch error:', err);
    return [];
  }
}

/**
 * Curated discovery queries for finding independent, unique, or smaller creators.
 */
export async function fetchDiscoverNewCandidates(
  excludedCategories: Category[] = []
): Promise<Video[]> {
  const candidateCategories: Category[] = [
    'Architecture',
    'Philosophy',
    'Photography',
    'Design',
    'Documentary',
    'Music',
    'Cinema',
  ].filter((c) => !excludedCategories.includes(c as Category)) as Category[];

  // Pick up to 2 distinct categories to discover
  const selected = candidateCategories.slice(0, 2);
  const pools = await gatherCategoryPools(selected);

  const combined: Video[] = [];
  for (const vids of Object.values(pools)) {
    combined.push(...(vids || []));
  }

  return combined;
}

/**
 * Discovers videos similar to user's recently watched or saved content.
 */
export async function fetchSimilarContentCandidates(
  history: WatchHistoryItem[] = [],
  savedVideos: Video[] = []
): Promise<Video[]> {
  // Use recent 2 items from history and 1 from saved
  const referenceVideos: Video[] = [
    ...history.slice(0, 2),
    ...savedVideos.slice(0, 1),
  ].filter(Boolean);

  if (referenceVideos.length === 0) return [];

  const candidates: Video[] = [];

  for (const ref of referenceVideos) {
    const cacheKey = ref.id;
    const now = Date.now();
    const cached = similarContentCache.get(cacheKey);
    if (cached && now - cached.timestamp < SIMILAR_CACHE_TTL) {
      candidates.push(...cached.videos);
      continue;
    }

    try {
      // Extract clean keywords from title (drop punctuation and channel artifacts)
      const cleanTitle = ref.title
        .replace(/[|•#\-_:()]/g, ' ')
        .split(' ')
        .filter((w) => w.length > 3)
        .slice(0, 4)
        .join(' ');

      if (cleanTitle.trim().length >= 4) {
        const res = await searchVideos(cleanTitle, { type: 'video', duration: 'any' });
        const filtered = (res.videos || []).filter((v) => v.id !== ref.id);
        similarContentCache.set(cacheKey, { timestamp: now, videos: filtered });
        candidates.push(...filtered.slice(0, 6));
      }
    } catch {
      // Ignore transient search error
    }
  }

  return candidates;
}

/**
 * Discovers videos matching active topic feedback keywords.
 */
export async function fetchTopicDiscoveryCandidates(
  boostedKeywords: Set<string> = new Set()
): Promise<Video[]> {
  if (boostedKeywords.size === 0) return [];

  const keywords = Array.from(boostedKeywords).slice(0, 3);
  const results: Video[] = [];

  for (const kw of keywords) {
    try {
      const res = await searchVideos(kw, { type: 'video', duration: 'any' });
      if (res.videos) {
        results.push(...res.videos.slice(0, 5));
      }
    } catch {
      // Ignore transient search error
    }
  }

  return results;
}

const subRelatedCache = new Map<string, { timestamp: number; videos: Video[] }>();
const SUB_RELATED_CACHE_TTL = 15 * 60 * 1000; // 15 minutes

/**
 * Traverses user's subscribed channels and recent uploads to discover related
 * videos and similar creators (replicating YouTube's algorithm for the FYP).
 */
export async function fetchSubscriptionRelatedCandidates(
  subscribedUploads: Video[] = []
): Promise<Video[]> {
  if (subscribedUploads.length === 0) return [];

  // Group by channel to sample diverse creator subjects
  const channelMap = new Map<string, { channelTitle: string; recentVideos: Video[] }>();
  for (const v of subscribedUploads) {
    if (!v.channelId) continue;
    if (!channelMap.has(v.channelId)) {
      channelMap.set(v.channelId, { channelTitle: v.channelTitle, recentVideos: [] });
    }
    const entry = channelMap.get(v.channelId)!;
    if (entry.recentVideos.length < 2) {
      entry.recentVideos.push(v);
    }
  }

  // Sample up to 5 diverse subscribed channels
  const channels = Array.from(channelMap.values()).slice(0, 5);
  const candidates: Video[] = [];
  const now = Date.now();

  for (const ch of channels) {
    const primaryVid = ch.recentVideos[0];
    if (!primaryVid) continue;

    const cacheKey = `sub_rel_${primaryVid.id}`;
    const cached = subRelatedCache.get(cacheKey);
    if (cached && now - cached.timestamp < SUB_RELATED_CACHE_TTL) {
      candidates.push(...cached.videos);
      continue;
    }

    try {
      // Extract subject keywords from video title (removing hashtags, pipes, punctuation)
      const cleanTitle = primaryVid.title
        .replace(/[|•#\-_:()\[\]]/g, ' ')
        .split(' ')
        .filter((w) => w.length > 3)
        .slice(0, 4)
        .join(' ');

      const query = cleanTitle.trim().length >= 4 ? cleanTitle : `${ch.channelTitle} videos`;
      const res = await searchVideos(query, { type: 'video', duration: 'any' });

      // Gather related videos by other creators or in the same genre
      const related = (res.videos || []).filter((v) => v.id !== primaryVid.id);
      subRelatedCache.set(cacheKey, { timestamp: now, videos: related });
      candidates.push(...related.slice(0, 8));
    } catch {
      // Ignore transient query failures
    }
  }

  return candidates;
}

export interface CandidateSourceDistribution {
  interestDiscovery: number;
  topicDiscovery: number;
  similarContentDiscovery: number;
  newCreatorDiscovery: number;
  popularTrendingDiscovery: number;
  subscriptionCandidates: number;
  totalCandidates: number;
  shortsFilteredOut: number;
  unknownClassifications: number;
}
