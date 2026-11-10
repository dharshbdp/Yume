import { Video, Category } from '../types';
import { fetchVideosByCategory } from '../api/youtube';
import { fetchSubscriptionsFeed } from '../api/youtubeAuthenticated';

// In-memory candidate pool cache with 10-minute expiry to preserve API quota
interface CategoryPoolCache {
  timestamp: number;
  videos: Video[];
}

const categoryCache = new Map<Category, CategoryPoolCache>();
const CATEGORY_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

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
  // Rotate through niche editorial categories that expand user horizons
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

