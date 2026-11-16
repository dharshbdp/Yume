import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../_lib/session';
import { getConfig } from '../_lib/config';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

export interface VideoComment {
  id: string;
  authorName: string;
  authorAvatarUrl: string;
  authorChannelId?: string;
  text: string;
  publishedAt: string;
  likeCount: string;
  replyCount?: number;
}

interface CommentsCacheEntry {
  timestamp: number;
  comments: VideoComment[];
  totalCount?: number;
}

const COMMENTS_CACHE = new Map<string, CommentsCacheEntry>();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

function decodeHtmlEntities(str?: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '');
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json');

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const videoId = url.searchParams.get('videoId');

  if (!videoId) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'invalid_request', message: 'Missing videoId query parameter' }));
    return;
  }

  const now = Date.now();
  const cached = COMMENTS_CACHE.get(videoId);
  if (cached && now - cached.timestamp < CACHE_TTL) {
    res.statusCode = 200;
    res.end(JSON.stringify({ comments: cached.comments, totalCount: cached.totalCount }));
    return;
  }

  const comments: VideoComment[] = [];
  let totalCount = 0;

  // 1. Try Official YouTube API (OAuth token or API Key)
  const auth = await getValidAccessToken(req, res);
  const config = getConfig(req.headers.host);
  const apiKey = config.youtubeApiKey;

  if (auth?.accessToken || apiKey) {
    try {
      const params = new URLSearchParams({
        part: 'snippet,replies',
        videoId,
        maxResults: '25',
        order: 'relevance',
      });
      if (!auth?.accessToken && apiKey) {
        params.set('key', apiKey);
      }
      const headers: Record<string, string> = {};
      if (auth?.accessToken) {
        headers.Authorization = `Bearer ${auth.accessToken}`;
      }

      const apiRes = await fetch(`${YOUTUBE_API_BASE}/commentThreads?${params.toString()}`, { headers });
      if (apiRes.ok) {
        const data = await apiRes.json();
        for (const item of data.items || []) {
          const top = item.snippet?.topLevelComment?.snippet;
          if (top) {
            const rawLikes = top.likeCount || 0;
            const likeCountStr = rawLikes >= 1000 ? `${(rawLikes / 1000).toFixed(1)}K` : `${rawLikes}`;
            comments.push({
              id: item.id || top.id || Math.random().toString(),
              authorName: top.authorDisplayName || 'User',
              authorAvatarUrl: top.authorProfileImageUrl || '',
              authorChannelId: top.authorChannelId?.value,
              text: decodeHtmlEntities(top.textDisplay || top.textOriginal || ''),
              publishedAt: top.publishedAt || new Date().toISOString(),
              likeCount: likeCountStr,
              replyCount: item.snippet?.totalReplyCount || 0,
            });
          }
        }
        totalCount = data.pageInfo?.totalResults || comments.length;
      }
    } catch (apiErr) {
      console.warn('[Comments API] Official API fetch error:', apiErr);
    }
  }

  // 2. High-fidelity Fallback using YouTube Innertube API if official comments were empty
  if (comments.length === 0) {
    try {
      const innertubeRes = await fetch('https://www.youtube.com/youtubei/v1/next', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20231201.00.00',
              hl: 'en',
              gl: 'US',
            },
          },
          videoId,
        }),
      });

      if (innertubeRes.ok) {
        const nextData = await innertubeRes.json();
        const twoCol = nextData?.contents?.twoColumnWatchNextResults;
        const results = twoCol?.results?.results?.contents || [];

        for (const sec of results) {
          const itemSection = sec?.itemSectionRenderer?.contents;
          if (Array.isArray(itemSection)) {
            for (const content of itemSection) {
              const cr = content?.commentThreadRenderer?.comment?.commentRenderer;
              if (cr) {
                const author = cr.authorText?.simpleText || 'User';
                const avatar = cr.authorThumbnail?.thumbnails?.[0]?.url || '';
                const text = cr.contentText?.runs?.map((r: any) => r.text).join('') || '';
                const time = cr.publishedTimeText?.runs?.[0]?.text || '';
                const likes = cr.voteCount?.simpleText || '0';
                const replyCount = cr.replyCount || 0;

                comments.push({
                  id: cr.commentId || Math.random().toString(),
                  authorName: author,
                  authorAvatarUrl: avatar,
                  text: decodeHtmlEntities(text),
                  publishedAt: time,
                  likeCount: likes,
                  replyCount,
                });
              }
            }
          }
        }
      }
    } catch (fallbackErr) {
      console.warn('[Comments API] Innertube fallback error:', fallbackErr);
    }
  }

  // Cache results
  COMMENTS_CACHE.set(videoId, {
    timestamp: now,
    comments,
    totalCount: totalCount || comments.length,
  });

  res.statusCode = 200;
  res.end(JSON.stringify({ comments, totalCount: totalCount || comments.length }));
}
