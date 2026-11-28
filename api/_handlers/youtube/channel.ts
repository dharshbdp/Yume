import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';
import { fetchUserChannelInfo } from '../../_lib/google.js';
import { getConfig } from '../../_lib/config.js';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

interface CachedChannel {
  id: string;
  title: string;
  avatarUrl: string;
  subscriberCount?: string;
  videoCount?: string;
  timestamp: number;
}

const CHANNEL_CACHE = new Map<string, CachedChannel>();
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json');

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const channelId = url.searchParams.get('id');
  const channelIdsParam = url.searchParams.get('ids');

  // Case 1: Fetching specific channel(s) by ID
  if (channelId || channelIdsParam) {
    const rawIds = (channelIdsParam ? channelIdsParam.split(',') : [channelId!])
      .map((id) => id.trim())
      .filter(Boolean);

    if (rawIds.length === 0) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'invalid_request', message: 'No valid channel IDs provided' }));
      return;
    }

    const results: Record<string, { id: string; title: string; avatarUrl: string; subscriberCount?: string }> = {};
    const missingIds: string[] = [];

    const now = Date.now();
    for (const id of rawIds) {
      const cached = CHANNEL_CACHE.get(id);
      if (cached && now - cached.timestamp < CACHE_TTL) {
        results[id] = {
          id: cached.id,
          title: cached.title,
          avatarUrl: cached.avatarUrl,
          subscriberCount: cached.subscriberCount,
        };
      } else {
        missingIds.push(id);
      }
    }

    if (missingIds.length > 0) {
      const auth = await getValidAccessToken(req, res);
      const config = getConfig(req.headers.host);
      const apiKey = config.youtubeApiKey;

      if (auth?.accessToken || apiKey) {
        try {
          const params = new URLSearchParams({
            part: 'snippet,statistics',
            id: missingIds.slice(0, 50).join(','),
          });
          if (!auth?.accessToken && apiKey) {
            params.set('key', apiKey);
          }
          const headers: Record<string, string> = {};
          if (auth?.accessToken) {
            headers.Authorization = `Bearer ${auth.accessToken}`;
          }

          const apiRes = await fetch(`${YOUTUBE_API_BASE}/channels?${params.toString()}`, { headers });
          if (apiRes.ok) {
            const data = await apiRes.json();
            for (const item of data.items || []) {
              const avatar =
                item.snippet?.thumbnails?.medium?.url ||
                item.snippet?.thumbnails?.default?.url ||
                item.snippet?.thumbnails?.high?.url ||
                '';
              const title = item.snippet?.title || '';
              const subCount = item.statistics?.subscriberCount;
              CHANNEL_CACHE.set(item.id, {
                id: item.id,
                title,
                avatarUrl: avatar,
                subscriberCount: subCount,
                timestamp: now,
              });
              results[item.id] = { id: item.id, title, avatarUrl: avatar, subscriberCount: subCount };
            }
          }
        } catch (apiErr) {
          console.warn('[YouTube API] Error fetching channel info via API:', apiErr);
        }
      }

      // High-fidelity fallback for any channels still unresolved
      for (const id of missingIds) {
        if (!results[id]) {
          try {
            const webRes = await fetch(`https://www.youtube.com/channel/${id}`, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept-Language': 'en-US,en;q=0.9',
              },
            });
            if (webRes.ok) {
              const html = await webRes.text();
              const ogImageMatch = html.match(/<meta property="og:image" content="([^"]+)"/);
              const avatarUrl = ogImageMatch ? ogImageMatch[1] : '';
              const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/);
              const title = titleMatch ? titleMatch[1] : '';

              if (avatarUrl) {
                CHANNEL_CACHE.set(id, {
                  id,
                  title,
                  avatarUrl,
                  timestamp: now,
                });
                results[id] = { id, title, avatarUrl };
              }
            }
          } catch (webErr) {
            console.warn(`[YouTube API] Web fallback error for channel ${id}:`, webErr);
          }
        }
      }
    }

    if (rawIds.length === 1) {
      const single = results[rawIds[0]];
      if (single) {
        res.statusCode = 200;
        res.end(JSON.stringify({ channel: single }));
        return;
      }
    }

    res.statusCode = 200;
    res.end(JSON.stringify({ channels: results }));
    return;
  }

  // Case 2: No ID provided -> return logged-in user's own channel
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
    const channelInfo = await fetchUserChannelInfo(auth.accessToken);
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        channel: channelInfo,
      })
    );
  } catch (err: any) {
    console.error('[YouTube API] Channel profile fetch error:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'fetch_failed', message: err?.message || 'Failed to fetch channel profile' }));
  }
}
