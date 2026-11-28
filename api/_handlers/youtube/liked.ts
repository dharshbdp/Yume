import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';
import { fetchLikedVideos } from '../../_lib/google.js';

function formatDuration(isoDuration?: string): string {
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

function formatViews(views?: string | number): string {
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

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pageToken = url.searchParams.get('pageToken') || undefined;

  res.setHeader('Content-Type', 'application/json');

  const auth = await getValidAccessToken(req, res);
  if (!auth) {
    res.statusCode = 401;
    res.end(
      JSON.stringify({
        error: 'unauthenticated',
        message: 'Active Google account session required.',
      })
    );
    return;
  }

  try {
    const data = await fetchLikedVideos(auth.accessToken, pageToken);
    const videos = (data.items || []).map((item: any) => ({
      id: item.id,
      title: item.snippet?.title || 'YouTube Video',
      description: item.snippet?.description || '',
      thumbnailUrl:
        item.snippet?.thumbnails?.maxres?.url ||
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
      channelId: item.snippet?.channelId || '',
      channelTitle: item.snippet?.channelTitle || 'YouTube Creator',
      publishedAt: item.snippet?.publishedAt || '',
      duration: formatDuration(item.contentDetails?.duration),
      viewCount: formatViews(item.statistics?.viewCount),
      likeCount: formatViews(item.statistics?.likeCount),
    }));

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        videos,
        nextPageToken: data.nextPageToken,
        pageInfo: data.pageInfo,
      })
    );
  } catch (err: any) {
    console.error('[YouTube API] Liked videos fetch error:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'fetch_failed', message: err?.message || 'Failed to fetch liked videos' }));
  }
}

