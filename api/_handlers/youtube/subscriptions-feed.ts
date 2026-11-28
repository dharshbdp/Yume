import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';
import { fetchSubscriptions } from '../../_lib/google.js';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

// In-memory cache for aggregated subscriptions feed per account: key = accountId
interface CacheEntry {
  videos: any[];
  timestamp: number;
}
const feedCache = new Map<string, CacheEntry>();
const CACHE_TTL = 3 * 60 * 1000; // 3 minutes

function parseIsoDuration(iso?: string): number {
  if (!iso) return 0;
  const match = iso.match(/P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const days = match[1] ? parseInt(match[1], 10) : 0;
  const hours = match[2] ? parseInt(match[2], 10) : 0;
  const minutes = match[3] ? parseInt(match[3], 10) : 0;
  const seconds = match[4] ? parseInt(match[4], 10) : 0;
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

function formatDurationSeconds(sec: number): string {
  if (sec <= 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
}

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

    // 4. Batch-enrich video durations and classify contentKind (up to 50 items)
    if (uniqueVideos.length > 0) {
      try {
        const idsToEnrich = uniqueVideos.slice(0, 50).map((v) => v.id).join(',');
        const enrichRes = await fetch(
          `${YOUTUBE_API_BASE}/videos?part=contentDetails,statistics,snippet&id=${idsToEnrich}`,
          { headers: { Authorization: `Bearer ${auth.accessToken}` } }
        );
        if (enrichRes.ok) {
          const enrichData = await enrichRes.json();
          const detailMap = new Map<string, any>();
          for (const item of enrichData.items || []) {
            detailMap.set(item.id, item);
          }

          for (const v of uniqueVideos) {
            const detail = detailMap.get(v.id);
            if (detail) {
              const rawIso = detail.contentDetails?.duration;
              const durationSeconds = parseIsoDuration(rawIso);
              v.duration = formatDurationSeconds(durationSeconds);
              v.durationSeconds = durationSeconds;
              const views = detail.statistics?.viewCount ? parseInt(detail.statistics.viewCount, 10) : 0;
              if (views >= 1_000_000) {
                v.viewCount = `${(views / 1_000_000).toFixed(1)}M views`;
              } else if (views >= 1_000) {
                v.viewCount = `${(views / 1_000).toFixed(1)}K views`;
              } else if (views > 0) {
                v.viewCount = `${views} views`;
              }
              const isShort =
                (durationSeconds > 0 && durationSeconds <= 60) ||
                (v.title && v.title.toLowerCase().includes('#shorts'));
              v.contentKind = isShort ? 'short' : 'long_form';
            } else {
              // Default classification based on title tags
              const isShort = v.title && v.title.toLowerCase().includes('#shorts');
              v.contentKind = isShort ? 'short' : 'long_form';
            }
          }
        }
      } catch (e) {
        console.warn('[Subscriptions Feed] Batch enrichment error:', e);
      }
    }

    // 5. Sort by publication date descending (newest first)
    uniqueVideos.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

    // 6. Cache result for this account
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

