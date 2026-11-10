import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../_lib/session';
import { fetchSubscriptions } from '../_lib/google';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

// In-memory cache for aggregated subscriptions feed per account: key = accountId
interface CacheEntry {
  videos: any[];
  timestamp: number;
}
const feedCache = new Map<string, CacheEntry>();
const CACHE_TTL = 3 * 60 * 1000; // 3 minutes

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const maxChannels = parseInt(url.searchParams.get('maxChannels') || '10', 10);
  const bypassCache = url.searchParams.get('refresh') === 'true';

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

  const accountId = auth.account.user.id;

  // Check cache unless refresh explicitly requested
  if (!bypassCache) {
    const cached = feedCache.get(accountId);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          videos: cached.videos,
          cached: true,
          count: cached.videos.length,
        })
      );
      return;
    }
  }

  try {
    // 1. Fetch user's subscriptions (first page of 50)
    const subsData = await fetchSubscriptions(auth.accessToken);
    const channels = (subsData.items || []).slice(0, Math.min(maxChannels, 15));

    if (channels.length === 0) {
      res.statusCode = 200;
      res.end(JSON.stringify({ videos: [], cached: false, count: 0 }));
      return;
    }

    // 2. For each channel, fetch latest uploads using the UU uploads playlist convention
    const playlistPromises = channels.map(async (sub: any) => {
      const channelId = sub.snippet?.resourceId?.channelId;
      if (!channelId || !channelId.startsWith('UC')) return [];

      const uploadsPlaylistId = channelId.startsWith('UC')
        ? 'UU' + channelId.slice(2)
        : null;

      if (!uploadsPlaylistId) return [];

      try {
        const pRes = await fetch(
          `${YOUTUBE_API_BASE}/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
            uploadsPlaylistId
          )}&maxResults=6`,
          { headers: { Authorization: `Bearer ${auth.accessToken}` } }
        );

        if (!pRes.ok) return [];
        const pData = await pRes.json();

        return (pData.items || [])
          .filter((item: any) => {
            const vid = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
            return !!vid && item.snippet?.title !== 'Private video';
          })
          .map((item: any) => {
            const id = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
            return {
              id,
              title: item.snippet?.title || 'YouTube Video',
              description: item.snippet?.description || '',
              thumbnailUrl:
                item.snippet?.thumbnails?.maxres?.url ||
                item.snippet?.thumbnails?.high?.url ||
                item.snippet?.thumbnails?.medium?.url ||
                `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
              channelId,
              channelTitle: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || sub.snippet?.title || 'Creator',
              channelThumbnailUrl: sub.snippet?.thumbnails?.default?.url || '',
              publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || '',
            };
          });
      } catch {
        return [];
      }
    });

    const results = await Promise.allSettled(playlistPromises);
    const allVideos: any[] = [];

    for (const resItem of results) {
      if (resItem.status === 'fulfilled' && Array.isArray(resItem.value)) {
        allVideos.push(...resItem.value);
      }
    }

    // 3. Deduplicate by video ID
    const seenIds = new Set<string>();
    const uniqueVideos = allVideos.filter((v) => {
      if (seenIds.has(v.id)) return false;
      seenIds.add(v.id);
      return true;
    });

    // 4. Sort by publication date descending (newest first)
    uniqueVideos.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

    // 5. Cache result for this account
    feedCache.set(accountId, {
      videos: uniqueVideos,
      timestamp: Date.now(),
    });

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        videos: uniqueVideos,
        cached: false,
        count: uniqueVideos.length,
      })
    );
  } catch (err: any) {
    console.error('[YouTube API] Subscriptions feed fetch error:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'fetch_failed', message: err?.message || 'Failed to fetch subscriptions feed' }));
  }
}

