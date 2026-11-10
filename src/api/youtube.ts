import { Video, Category, SearchSortFilter } from '../types';
import { MOCK_VIDEOS, CATEGORY_QUERIES } from './mockData';
import { getApiKey } from './apiKeyManager';

const BASE_URL = 'https://www.googleapis.com/youtube/v3';

// Format ISO 8601 duration (e.g., PT1H2M10S -> 1:02:10 or PT14M22S -> 14:22)
export function formatDuration(isoDuration?: string): string {
  if (!isoDuration) return '';
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return '';

  const hours = match[1] ? parseInt(match[1], 10) : 0;
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  const seconds = match[3] ? parseInt(match[3], 10) : 0;

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

// Format numbers into human readable compact views (e.g. 1420000 -> 1.4M views)
export function formatViews(views?: string | number): string {
  if (!views) return '';
  const num = typeof views === 'string' ? parseInt(views, 10) : views;
  if (isNaN(num)) return '';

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

// Helper to batch fetch video duration and view counts
async function enrichVideoDetails(videos: Video[], apiKey: string): Promise<Video[]> {
  if (videos.length === 0 || !apiKey) return videos;

  try {
    const videoIds = videos.map((v) => v.id).join(',');
    const url = `${BASE_URL}/videos?part=contentDetails,statistics&id=${videoIds}&key=${apiKey}`;
    const res = await fetch(url);
    if (!res.ok) return videos;

    const data = await res.json();
    const detailsMap = new Map<string, { duration: string; views: string; likes: string }>();

    for (const item of data.items || []) {
      detailsMap.set(item.id, {
        duration: formatDuration(item.contentDetails?.duration),
        views: formatViews(item.statistics?.viewCount),
        likes: formatViews(item.statistics?.likeCount),
      });
    }

    return videos.map((v) => {
      const detail = detailsMap.get(v.id);
      return {
        ...v,
        duration: detail?.duration || v.duration || '',
        viewCount: detail?.views || v.viewCount || '',
        likeCount: detail?.likes || v.likeCount || '',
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
}

// 1. Fetch videos by category
export async function fetchVideosByCategory(
  category: Category = 'All',
  pageToken?: string
): Promise<FetchResult> {
  const apiKey = getApiKey();

  if (!apiKey) {
    // Return curated mock data simulating network delay
    await new Promise((r) => setTimeout(r, 250));
    let filtered = [...MOCK_VIDEOS];
    if (category !== 'All') {
      const query = (CATEGORY_QUERIES[category] || '').toLowerCase();
      filtered = MOCK_VIDEOS.filter((v) => {
        const text = `${v.title} ${v.description}`.toLowerCase();
        return query.split(' ').some((q) => text.includes(q));
      });
      // Fallback if filter is too narrow
      if (filtered.length === 0) {
        filtered = [...MOCK_VIDEOS].reverse();
      }
    }
    return { videos: filtered, isMock: true };
  }

  try {
    const q = CATEGORY_QUERIES[category] || 'editorial architecture design documentary 4k';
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
      return { videos: MOCK_VIDEOS, isMock: true };
    }

    const data = await res.json();
    const rawVideos: Video[] = (data.items || []).map((item: any) => ({
      id: item.id.videoId,
      title: item.snippet.title,
      description: item.snippet.description,
      thumbnailUrl:
        item.snippet.thumbnails.maxres?.url ||
        item.snippet.thumbnails.high?.url ||
        item.snippet.thumbnails.medium?.url,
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
  } catch (err) {
    console.error('Fetch videos error, using mock fallback:', err);
    return { videos: MOCK_VIDEOS, isMock: true };
  }
}

// 2. Search videos
export async function searchVideos(
  query: string,
  sortBy: SearchSortFilter = 'relevance',
  pageToken?: string
): Promise<FetchResult> {
  const apiKey = getApiKey();

  if (!apiKey) {
    await new Promise((r) => setTimeout(r, 200));
    const normalized = query.toLowerCase().trim();
    let results = MOCK_VIDEOS.filter((v) =>
      `${v.title} ${v.description} ${v.channelTitle}`.toLowerCase().includes(normalized)
    );
    if (results.length === 0) {
      results = MOCK_VIDEOS;
    }
    return { videos: results, isMock: true };
  }

  try {
    const params = new URLSearchParams({
      part: 'snippet',
      maxResults: '16',
      q: query,
      type: 'video',
      videoEmbeddable: 'true',
      order: sortBy === 'date' ? 'date' : sortBy === 'viewCount' ? 'viewCount' : 'relevance',
      key: apiKey,
      ...(pageToken ? { pageToken } : {}),
    });

    const res = await fetch(`${BASE_URL}/search?${params.toString()}`);
    if (!res.ok) {
      return { videos: MOCK_VIDEOS, isMock: true };
    }

    const data = await res.json();
    const rawVideos: Video[] = (data.items || []).map((item: any) => ({
      id: item.id.videoId,
      title: item.snippet.title,
      description: item.snippet.description,
      thumbnailUrl:
        item.snippet.thumbnails.maxres?.url ||
        item.snippet.thumbnails.high?.url ||
        item.snippet.thumbnails.medium?.url,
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
  } catch (err) {
    console.error('Search videos error:', err);
    return { videos: MOCK_VIDEOS, isMock: true };
  }
}

// 3. Fetch single video details
export async function fetchVideoDetails(videoId: string): Promise<Video> {
  const apiKey = getApiKey();
  const mockMatch = MOCK_VIDEOS.find((v) => v.id === videoId);

  if (!apiKey) {
    if (mockMatch) return mockMatch;
    return {
      id: videoId,
      title: 'YouTube Video',
      description: 'Streamed through Yume client.',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      channelId: 'channel_id',
      channelTitle: 'Creator',
      publishedAt: new Date().toISOString(),
    };
  }

  try {
    const url = `${BASE_URL}/videos?part=snippet,contentDetails,statistics&id=${videoId}&key=${apiKey}`;
    const res = await fetch(url);
    if (!res.ok) {
      if (mockMatch) return mockMatch;
      throw new Error(`Failed to fetch video: ${res.statusText}`);
    }

    const data = await res.json();
    const item = data.items?.[0];
    if (!item) {
      if (mockMatch) return mockMatch;
      throw new Error('Video not found');
    }

    return {
      id: item.id,
      title: item.snippet.title,
      description: item.snippet.description,
      thumbnailUrl:
        item.snippet.thumbnails.maxres?.url ||
        item.snippet.thumbnails.high?.url ||
        item.snippet.thumbnails.medium?.url,
      channelId: item.snippet.channelId,
      channelTitle: item.snippet.channelTitle,
      publishedAt: item.snippet.publishedAt,
      duration: formatDuration(item.contentDetails?.duration),
      viewCount: formatViews(item.statistics?.viewCount),
      likeCount: formatViews(item.statistics?.likeCount),
    };
  } catch (err) {
    console.warn('Video details fetch error, using fallback:', err);
    if (mockMatch) return mockMatch;
    return {
      id: videoId,
      title: 'YouTube Video',
      description: 'Streamed through Yume client.',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      channelId: 'channel_id',
      channelTitle: 'Creator',
      publishedAt: new Date().toISOString(),
    };
  }
}

// 4. Fetch related videos
export async function fetchRelatedVideos(currentVideoId: string, titleHint?: string): Promise<Video[]> {
  const apiKey = getApiKey();

  if (!apiKey) {
    // Return other mock videos
    return MOCK_VIDEOS.filter((v) => v.id !== currentVideoId).slice(0, 6);
  }

  try {
    // Query related videos using title keywords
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
      return MOCK_VIDEOS.filter((v) => v.id !== currentVideoId).slice(0, 6);
    }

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
          item.snippet.thumbnails.medium?.url,
        channelId: item.snippet.channelId,
        channelTitle: item.snippet.channelTitle,
        publishedAt: item.snippet.publishedAt,
      }));

    return enrichVideoDetails(rawVideos, apiKey);
  } catch (err) {
    console.warn('Related videos fetch error:', err);
    return MOCK_VIDEOS.filter((v) => v.id !== currentVideoId).slice(0, 6);
  }
}

