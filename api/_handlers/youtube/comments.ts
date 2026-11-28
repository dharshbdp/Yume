import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';
import { getConfig } from '../../_lib/config.js';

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
  if (cached && now - cached.timestamp < CACHE_TTL && cached.comments.length > 0) {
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

  // 2. High-fidelity Innertube Fallback (handles modern YouTube comments pipeline)
  if (comments.length === 0) {
    try {
      const nextRes = await fetch('https://www.youtube.com/youtubei/v1/next', {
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

      if (nextRes.ok) {
        const nextData = await nextRes.json();
        const sec = nextData.contents?.twoColumnWatchNextResults?.results?.results?.contents;
        const commentSec = sec?.find(
          (s: any) => s.itemSectionRenderer?.sectionIdentifier === 'comment-item-section'
        );
        const continuationToken =
          commentSec?.itemSectionRenderer?.contents?.[0]?.continuationItemRenderer?.continuationEndpoint
            ?.continuationCommand?.token;

        if (continuationToken) {
          const comRes = await fetch('https://www.youtube.com/youtubei/v1/next', {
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
              continuation: continuationToken,
            }),
          });

          if (comRes.ok) {
            const comData = await comRes.json();

            // Check modern frameworkUpdates entityBatchUpdate mutations
            const mutations = comData.frameworkUpdates?.entityBatchUpdate?.mutations;
            if (Array.isArray(mutations)) {
              for (const m of mutations) {
                const p = m.payload?.commentEntityPayload;
                if (p && p.properties?.content?.content) {
                  const author = p.author?.displayName || 'YouTube User';
                  const avatar = p.author?.avatarThumbnailUrl || '';
                  const text = p.properties?.content?.content || '';
                  const time = p.properties?.publishedTime || 'Recently';
                  const likes = p.toolbar?.likeCountNotliked || '0';
                  const replies = p.toolbar?.replyCount ? parseInt(p.toolbar.replyCount, 10) : 0;

                  comments.push({
                    id: p.properties?.commentId || Math.random().toString(),
                    authorName: author,
                    authorAvatarUrl: avatar,
                    text: decodeHtmlEntities(text),
                    publishedAt: time,
                    likeCount: likes,
                    replyCount: replies,
                  });
                }
              }
            }

            // Fallback check on onResponseReceivedEndpoints continuation items
            if (comments.length === 0) {
              const endpoints = comData.onResponseReceivedEndpoints;
              if (Array.isArray(endpoints)) {
                for (const ep of endpoints) {
                  const action = ep.reloadContinuationItemsCommand || ep.appendContinuationItemsAction;
                  for (const item of action?.continuationItems || []) {
                    const cr = item.commentThreadRenderer?.comment?.commentRenderer;
                    if (cr) {
                      comments.push({
                        id: cr.commentId || Math.random().toString(),
                        authorName: cr.authorText?.simpleText || 'User',
                        authorAvatarUrl: cr.authorThumbnail?.thumbnails?.[0]?.url || '',
                        text: decodeHtmlEntities(cr.contentText?.runs?.map((r: any) => r.text).join('') || ''),
                        publishedAt: cr.publishedTimeText?.runs?.[0]?.text || '',
                        likeCount: cr.voteCount?.simpleText || '0',
                        replyCount: cr.replyCount || 0,
                      });
                    }
                  }
                }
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
  if (comments.length > 0) {
    COMMENTS_CACHE.set(videoId, {
      timestamp: now,
      comments,
      totalCount: totalCount || comments.length,
    });
  }

  res.statusCode = 200;
  res.end(JSON.stringify({ comments, totalCount: totalCount || comments.length }));
}
