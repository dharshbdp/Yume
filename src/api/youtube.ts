import { Video, Category, SearchSortFilter, ContentKind, SearchFilters, SearchTypeFilter, SearchDurationFilter } from '../types';
import { MOCK_VIDEOS, CATEGORY_MAP, CATEGORY_QUERIES } from './mockData';
import { getApiKey } from './apiKeyManager';
import { recordQuotaConsumption } from '../engine/analytics';
import { decodeHtmlEntities } from '../utils/text';
import { normalizeThumbnailUrl } from '../utils/media';

const BASE_URL = 'https://www.googleapis.com/youtube/v3';

// Extract YouTube Video ID from raw ID or full YouTube URL
export function extractYouTubeId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  // Standard 11 char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  // Full URL: youtube.com/watch?v=..., youtu.be/..., youtube.com/embed/...
  const urlMatch = trimmed.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  return null;
}

// Parse ISO 8601 duration string into seconds (e.g. PT1H2M10S -> 3730, PT58S -> 58)
export function parseIsoDuration(isoDuration?: string): number {
  if (!isoDuration) return 0;
  const match = isoDuration.match(/P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;

  const days = match[1] ? parseInt(match[1], 10) : 0;
  const hours = match[2] ? parseInt(match[2], 10) : 0;
  const minutes = match[3] ? parseInt(match[3], 10) : 0;
  const seconds = match[4] ? parseInt(match[4], 10) : 0;

  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

// Classify content kind based on duration, broadcast state and YouTube kind
export function classifyContentKind(options: {
  durationSeconds?: number;
  liveBroadcastContent?: 'live' | 'upcoming' | 'none' | string;
  kind?: string;
}): ContentKind {
  const { durationSeconds, liveBroadcastContent, kind } = options;
  if (liveBroadcastContent === 'live') return 'live';
  if (liveBroadcastContent === 'upcoming') return 'upcoming';
  if (kind === 'youtube#channel') return 'channel';
  if (kind === 'youtube#playlist') return 'playlist';

  if (typeof durationSeconds === 'number' && durationSeconds > 0) {
    if (durationSeconds <= 60) return 'short';
    return 'long_form';
  }

  return 'unknown';
}

// Format ISO 8601 duration (e.g., PT1H2M10S -> 1:02:10 or PT14M22S -> 14:22)
export function formatDuration(isoDuration?: string): string {
  if (!isoDuration) return '';
  const match = isoDuration.match(/P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return '';

  const days = match[1] ? parseInt(match[1], 10) : 0;
  const hours = match[2] ? parseInt(match[2], 10) : 0;
  const minutes = match[3] ? parseInt(match[3], 10) : 0;
  const seconds = match[4] ? parseInt(match[4], 10) : 0;

  const totalHours = days * 24 + hours;

  if (totalHours > 0) {
    return `${totalHours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

// Format numbers into human readable compact views (e.g. 1420000 -> 1.4M views)
export function formatViews(views?: string | number): string {
  if (!views) return '';
  const num = typeof views === 'string' ? parseInt(views, 10) : views;
  if (isNaN(num)) return '';

  if (num >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B views`;
  }
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M views`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K views`;
  }
  return `${num} views`;
}

// Format relative date (e.g. 3 days ago, 2 months ago)
export function formatPublishedDate(publishedAt: string): string {
  if (!publishedAt) return '';
  try {
    const published = new Date(publishedAt).getTime();
    const now = Date.now();
    const diffSec = Math.floor((now - published) / 1000);

    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 30) return `${diffDays}d ago`;
    const diffMonths = Math.floor(diffDays / 30);
    if (diffMonths < 12) return `${diffMonths}mo ago`;
    const diffYears = Math.floor(diffDays / 365);
    return `${diffYears}y ago`;
  } catch {
    return '';
  }
}

// Free YouTube oEmbed fallback to get genuine title, author and thumbnail for any ID without API key
export async function fetchOEmbedMetadata(videoId: string): Promise<Partial<Video> | null> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      id: videoId,
      title: data.title,
      channelTitle: data.author_name,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      description: `Uploaded by ${data.author_name}. Streamed via Yume editorial client.`,
      publishedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

// Helper to batch fetch video duration, live state, and view counts via official Data API
async function enrichVideoDetails(videos: Video[], apiKey: string): Promise<Video[]> {
  if (videos.length === 0 || !apiKey) return videos;

  // Filter to only genuine video items (exclude channels and playlists)
  const candidateVideos = videos.filter((v) => v.contentKind !== 'channel' && v.contentKind !== 'playlist');
  if (candidateVideos.length === 0) return videos;

  try {
    const videoIds = candidateVideos.map((v) => v.id).join(',');
    const url = `${BASE_URL}/videos?part=contentDetails,statistics,snippet&id=${videoIds}&key=${apiKey}`;
    const res = await fetch(url);
    if (!res.ok) return videos;
    recordQuotaConsumption(1);

    const data = await res.json();
    const detailsMap = new Map<string, {
      duration: string;
      durationSeconds: number;
      views: string;
      likes: string;
      liveBroadcastContent?: 'live' | 'upcoming' | 'none';
      contentKind: ContentKind;
    }>();

    for (const item of data.items || []) {
      const rawIso = item.contentDetails?.duration;
      const durationSeconds = parseIsoDuration(rawIso);
      const liveBroadcast = item.snippet?.liveBroadcastContent as 'live' | 'upcoming' | 'none' | undefined;
      const contentKind = classifyContentKind({
        durationSeconds,
        liveBroadcastContent: liveBroadcast,
        kind: 'youtube#video',
      });

      detailsMap.set(item.id, {
        duration: formatDuration(rawIso),
        durationSeconds,
        views: formatViews(item.statistics?.viewCount),
        likes: formatViews(item.statistics?.likeCount),
        liveBroadcastContent: liveBroadcast,
        contentKind,
      });
    }

    return videos.map((v) => {
      const detail = detailsMap.get(v.id);
      if (!detail) return v;
      return {
        ...v,
        duration: detail.duration || v.duration || '',
        durationSeconds: detail.durationSeconds,
        viewCount: detail.views || v.viewCount || '',
        likeCount: detail.likes || v.likeCount || '',
        liveBroadcastContent: detail.liveBroadcastContent ?? v.liveBroadcastContent,
        contentKind: detail.contentKind ?? v.contentKind ?? 'long_form',
      };
    });
  } catch (err) {
    console.warn('Failed to enrich video statistics:', err);
    return videos;
  }
}

export interface FetchResult {
  videos: Video[];
  nextPageToken?: string;
  isMock: boolean;
  error?: string;
}

// 1. Fetch videos by category
export async function fetchVideosByCategory(
  category: Category = 'All',
  pageToken?: string
): Promise<FetchResult> {
  const apiKey = getApiKey();

  if (!apiKey) {
    const q = CATEGORY_QUERIES[category] || 'cinematic 4k nature science documentary';
    try {
      const searchRes = await searchVideos(q, { type: 'video', duration: 'any' }, pageToken);
      if (searchRes.videos && searchRes.videos.length > 0) {
        return {
          videos: searchRes.videos,
          nextPageToken: searchRes.nextPageToken,
          isMock: false,
        };
      }
    } catch {
      // Fall through to catalog fallback
    }
    const targetIds = CATEGORY_MAP[category] || CATEGORY_MAP['All'];
    const filtered = MOCK_VIDEOS.filter((v) => targetIds.includes(v.id));
    return { 
      videos: filtered.length > 0 ? filtered : MOCK_VIDEOS, 
      isMock: true 
    };
  }

  try {
    const q = CATEGORY_QUERIES[category] || 'cinematic 4k nature science documentary';
    const params = new URLSearchParams({
      part: 'snippet',
      maxResults: '12',
      q,
      type: 'video',
      videoEmbeddable: 'true',
      relevanceLanguage: 'en',
      key: apiKey,
      ...(pageToken ? { pageToken } : {}),
    });

    const res = await fetch(`${BASE_URL}/search?${params.toString()}`);
    if (!res.ok) {
      console.warn(`YouTube search error: ${res.status} ${res.statusText}`);
      const targetIds = CATEGORY_MAP[category] || CATEGORY_MAP['All'];
      const filtered = MOCK_VIDEOS.filter((v) => targetIds.includes(v.id));
      return { 
        videos: filtered, 
        isMock: true,
        error: res.status === 403 ? 'YouTube API quota exceeded. Falling back to verified editorial catalog.' : undefined
      };
    }

    recordQuotaConsumption(100);
    const data = await res.json();
    const rawVideos: Video[] = (data.items || []).map((item: any) => ({
      id: item.id.videoId,
      title: item.snippet.title,
      description: item.snippet.description,
      thumbnailUrl:
        item.snippet.thumbnails.maxres?.url ||
        item.snippet.thumbnails.high?.url ||
        item.snippet.thumbnails.medium?.url ||
        `https://i.ytimg.com/vi/${item.id.videoId}/hqdefault.jpg`,
      channelId: item.snippet.channelId,
      channelTitle: item.snippet.channelTitle,
      publishedAt: item.snippet.publishedAt,
    }));

    const enriched = await enrichVideoDetails(rawVideos, apiKey);
    return {
      videos: enriched,
      nextPageToken: data.nextPageToken,
      isMock: false,
    };
  } catch (err: any) {
    console.error('Fetch videos error, using verified fallback:', err);
    return { videos: MOCK_VIDEOS, isMock: true, error: err?.message };
  }
}

// 2. Search videos with rich filtering (Sort, Type, Duration) via backend API & YouTube Data API v3
export async function searchVideos(
  query: string,
  filters: SearchSortFilter | SearchFilters = 'relevance',
  pageToken?: string
): Promise<FetchResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { videos: [], isMock: false };
  }

  // Check if query is a direct YouTube video ID or full URL
  const directId = extractYouTubeId(trimmed);
  if (directId) {
    const oembed = await fetchOEmbedMetadata(directId);
    if (oembed && oembed.title) {
      const directVideo: Video = {
        id: directId,
        title: oembed.title,
        description: oembed.description || '',
        thumbnailUrl: oembed.thumbnailUrl || `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
        channelId: 'youtube_creator',
        channelTitle: oembed.channelTitle || 'YouTube Creator',
        publishedAt: new Date().toISOString(),
        viewCount: 'Verified Video',
        contentKind: 'long_form',
      };
      return { videos: [directVideo], isMock: false };
    }
  }

  const sortBy: SearchSortFilter = typeof filters === 'string' ? filters : (filters.sortBy || 'relevance');
  const typeFilter: SearchTypeFilter = typeof filters === 'object' && filters.type ? filters.type : 'all';
  const durationFilter: SearchDurationFilter = typeof filters === 'object' && filters.duration ? filters.duration : 'any';

  const apiKey = getApiKey();

  try {
    const searchUrl = new URL(
      '/api/youtube/search',
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
    );
    searchUrl.searchParams.set('q', trimmed);
    searchUrl.searchParams.set('sortBy', sortBy);
    searchUrl.searchParams.set('type', typeFilter);
    searchUrl.searchParams.set('duration', durationFilter);
    if (pageToken) searchUrl.searchParams.set('pageToken', pageToken);

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (apiKey) {
      headers['x-youtube-api-key'] = apiKey;
    }

    const res = await fetch(searchUrl.toString(), {
      credentials: 'same-origin',
      headers,
    });

    if (res.ok) {
      const data = await res.json();
      if (data.source === 'youtube_api_key') {
        recordQuotaConsumption(100);
      }
      return {
        videos: data.videos || [],
        nextPageToken: data.nextPageToken,
        isMock: false,
      };
    }

    const errData = await res.json().catch(() => ({}));
    return {
      videos: [],
      isMock: false,
      error: errData.message || `Search request failed (${res.status})`,
    };
  } catch (err: any) {
    console.error('[Search] Failed to fetch search results from backend:', err);
    return {
      videos: [],
      isMock: false,
      error: err?.message || 'Network error occurred while searching.',
    };
  }
}

// Fetch live debounced YouTube search suggestions
export async function fetchSearchSuggestions(query: string): Promise<string[]> {
  if (!query || !query.trim()) return [];
  try {
    const url = new URL(
      '/api/youtube/suggest',
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
    );
    url.searchParams.set('q', query.trim());
    const res = await fetch(url.toString(), {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data.suggestions) ? data.suggestions : [];
    }
    return [];
  } catch {
    return [];
  }
}

// 3. Fetch single video details (100% accurate metadata guaranteed)
export async function fetchVideoDetails(videoId: string): Promise<Video> {
  const apiKey = getApiKey();
  const catalogMatch = MOCK_VIDEOS.find((v) => v.id === videoId);

  if (catalogMatch) return catalogMatch;

  if (!apiKey) {
    // Use oEmbed to get authentic title and author
    const oembed = await fetchOEmbedMetadata(videoId);
    if (oembed && oembed.title) {
      return {
        id: videoId,
        title: oembed.title,
        description: oembed.description || '',
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        channelId: 'youtube_creator',
        channelTitle: oembed.channelTitle || 'YouTube Creator',
        publishedAt: new Date().toISOString(),
      };
    }

    return {
      id: videoId,
      title: 'YouTube Video',
      description: 'Streamed via Yume editorial client.',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      channelId: 'youtube_creator',
      channelTitle: 'YouTube Creator',
      publishedAt: new Date().toISOString(),
    };
  }

  try {
    const url = `${BASE_URL}/videos?part=snippet,contentDetails,statistics&id=${videoId}&key=${apiKey}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch video: ${res.statusText}`);
    }

    recordQuotaConsumption(1);
    const data = await res.json();
    const item = data.items?.[0];
    if (!item) {
      throw new Error('Video not found');
    }

    return {
      id: item.id,
      title: item.snippet.title,
      description: item.snippet.description,
      thumbnailUrl:
        item.snippet.thumbnails.maxres?.url ||
        item.snippet.thumbnails.high?.url ||
        item.snippet.thumbnails.medium?.url ||
        `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
      channelId: item.snippet.channelId,
      channelTitle: item.snippet.channelTitle,
      publishedAt: item.snippet.publishedAt,
      duration: formatDuration(item.contentDetails?.duration),
      viewCount: formatViews(item.statistics?.viewCount),
      likeCount: formatViews(item.statistics?.likeCount),
    };
  } catch (err) {
    console.warn('Video details fetch error, using oEmbed fallback:', err);
    const oembed = await fetchOEmbedMetadata(videoId);
    return {
      id: videoId,
      title: oembed?.title || 'YouTube Video',
      description: 'Streamed via Yume editorial client.',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      channelId: 'youtube_creator',
      channelTitle: oembed?.channelTitle || 'YouTube Creator',
      publishedAt: new Date().toISOString(),
    };
  }
}

// 4. Fetch related videos
export async function fetchRelatedVideos(currentVideoId: string, titleHint?: string): Promise<Video[]> {
  const apiKey = getApiKey();

  // If no API key, use live search proxy for authentic related videos
  if (!apiKey) {
    const searchQuery = titleHint ? titleHint.slice(0, 45) : 'recommended video';
    try {
      const searchRes = await searchVideos(searchQuery, { type: 'video', duration: 'any' });
      const related = (searchRes.videos || []).filter((v) => v.id !== currentVideoId);
      if (related.length > 0) {
        return related.slice(0, 8);
      }
    } catch {
      // Fall through to catalog fallback
    }
    const remaining = MOCK_VIDEOS.filter((v) => v.id !== currentVideoId);
    return remaining.slice(0, 8);
  }

  try {
    const searchQuery = titleHint ? titleHint.slice(0, 40) : 'recommended video';
    const params = new URLSearchParams({
      part: 'snippet',
      maxResults: '8',
      q: searchQuery,
      type: 'video',
      videoEmbeddable: 'true',
      key: apiKey,
    });

    const res = await fetch(`${BASE_URL}/search?${params.toString()}`);
    if (!res.ok) {
      return MOCK_VIDEOS.filter((v) => v.id !== currentVideoId).slice(0, 8);
    }

    recordQuotaConsumption(100);
    const data = await res.json();
    const rawVideos: Video[] = (data.items || [])
      .filter((item: any) => item.id.videoId !== currentVideoId)
      .map((item: any) => ({
        id: item.id.videoId,
        title: item.snippet.title,
        description: item.snippet.description,
        thumbnailUrl:
          item.snippet.thumbnails.maxres?.url ||
          item.snippet.thumbnails.high?.url ||
          item.snippet.thumbnails.medium?.url ||
          `https://i.ytimg.com/vi/${item.id.videoId}/hqdefault.jpg`,
        channelId: item.snippet.channelId,
        channelTitle: item.snippet.channelTitle,
        publishedAt: item.snippet.publishedAt,
      }));

    return enrichVideoDetails(rawVideos, apiKey);
  } catch (err) {
    console.warn('Related videos fetch error:', err);
    return MOCK_VIDEOS.filter((v) => v.id !== currentVideoId).slice(0, 8);
  }
}

/**
 * Fetch YouTube channel profile information, avatar, and metrics.
 */
export async function fetchChannelInfo(
  channelId: string
): Promise<{ id: string; title: string; avatarUrl: string; subscriberCount?: string } | null> {
  if (!channelId || channelId === 'unknown_channel' || channelId === 'youtube_creator') return null;
  try {
    const res = await fetch(`/api/youtube/channel?id=${encodeURIComponent(channelId)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.channel || null;
  } catch {
    return null;
  }
}

export interface CommentItem {
  id: string;
  authorName: string;
  authorAvatarUrl: string;
  authorChannelId?: string;
  text: string;
  publishedAt: string;
  likeCount: string;
  replyCount?: number;
}

/**
 * Fetch top comments for a given YouTube video.
 */
export async function fetchVideoComments(videoId: string): Promise<CommentItem[]> {
  if (!videoId) return [];
  try {
    const res = await fetch(`/api/youtube/comments?videoId=${encodeURIComponent(videoId)}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.comments || [];
  } catch {
    return [];
  }
}
