import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';
import { getConfig } from '../../_lib/config.js';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

export interface VideoDetailedInfo {
  id: string;
  title: string;
  description: string;
  viewCount: string;
  rawViewCount: number;
  likeCount: string;
  rawLikeCount: number;
  channelId: string;
  channelTitle: string;
  channelThumbnailUrl?: string;
  subscriberCount?: string;
  publishedAt: string;
  relatedVideos: Array<{
    id: string;
    title: string;
    description: string;
    thumbnailUrl: string;
    channelId: string;
    channelTitle: string;
    channelThumbnailUrl?: string;
    viewCount?: string;
    publishedAt: string;
    duration?: string;
  }>;
}

interface CacheEntry {
  timestamp: number;
  data: VideoDetailedInfo;
}

const DETAILS_CACHE = new Map<string, CacheEntry>();
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

function formatViews(views?: string | number): string {
  if (!views) return '';
  const num = typeof views === 'string' ? parseInt(views.replace(/,/g, ''), 10) : views;
  if (isNaN(num)) return typeof views === 'string' ? views : '';
  if (num >= 1_000_000_000) {
    return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B views`;
  }
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M views`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K views`;
  }
  return `${num.toLocaleString()} views`;
}

function parseCount(text?: string): number {
  if (!text) return 0;
  const cleaned = text.trim().toUpperCase().replace(/,/g, '').replace(/VIEWS?/i, '').trim();
  if (cleaned.endsWith('B')) return Math.round(parseFloat(cleaned) * 1_000_000_000);
  if (cleaned.endsWith('M')) return Math.round(parseFloat(cleaned) * 1_000_000);
  if (cleaned.endsWith('K')) return Math.round(parseFloat(cleaned) * 1_000);
  const num = parseInt(cleaned, 10);
  return isNaN(num) ? 0 : num;
}

function decodeHtmlEntities(str?: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json');

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const videoId = url.searchParams.get('videoId');

  if (!videoId) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'invalid_request', message: 'Missing videoId' }));
    return;
  }

  const now = Date.now();
  const cached = DETAILS_CACHE.get(videoId);
  if (cached && now - cached.timestamp < CACHE_TTL) {
    res.statusCode = 200;
    res.end(JSON.stringify({ details: cached.data }));
    return;
  }

  let title = '';
  let description = '';
  let rawViewCount = 0;
  let viewCountStr = '';
  let rawLikeCount = 0;
  let likeCountStr = '';
  let channelId = '';
  let channelTitle = '';
  let channelThumbnailUrl = '';
  let subscriberCount = '';
  let publishedAt = new Date().toISOString();
  const relatedVideos: VideoDetailedInfo['relatedVideos'] = [];

  // 1. Fetch live YouTube player data (for real view count and complete full description)
  try {
    const playerRes = await fetch('https://www.youtube.com/youtubei/v1/player', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20231201.00.00' } },
        videoId,
      }),
    });

    if (playerRes.ok) {
      const playerData = await playerRes.json();
      const vd = playerData.videoDetails;
      if (vd) {
        title = vd.title || '';
        description = vd.shortDescription || '';
        rawViewCount = parseInt(vd.viewCount || '0', 10) || 0;
        viewCountStr = formatViews(rawViewCount);
        channelId = vd.channelId || '';
        channelTitle = vd.author || '';
      }
    }
  } catch (playerErr) {
    console.warn('[VideoDetails API] Player endpoint error:', playerErr);
  }

  // 2. Fetch live YouTube next data (for exact live like count & genuine related videos)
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
        context: { client: { clientName: 'WEB', clientVersion: '2.20231201.00.00' } },
        videoId,
      }),
    });

    if (nextRes.ok) {
      const nextData = await nextRes.json();
      const results = nextData.contents?.twoColumnWatchNextResults?.results?.results?.contents;
      const primary = results?.find((c: any) => c.videoPrimaryInfoRenderer)?.videoPrimaryInfoRenderer;
      const actions = primary?.videoActions?.menuRenderer?.topLevelButtons;

      // 1. Extract live view count from primary renderer if available
      const viewCountRenderer = primary?.viewCount?.videoViewCountRenderer;
      const rawViewStr = viewCountRenderer?.originalViewCount || viewCountRenderer?.viewCount?.simpleText;
      if (rawViewStr) {
        const parsedViews = parseInt(rawViewStr.replace(/,/g, ''), 10);
        if (!isNaN(parsedViews) && parsedViews > 0) {
          rawViewCount = parsedViews;
          viewCountStr = formatViews(rawViewCount);
        }
      }

      // 2. Extract real live like count (short text and exact number)
      if (Array.isArray(actions) && actions.length > 0) {
        const likeVM = actions[0]?.segmentedLikeDislikeButtonViewModel;
        if (likeVM) {
          const entity = likeVM.likeCountEntity;
          const shortLike = entity?.likeCountIfIndifferent?.content || entity?.likeCountIfLiked?.content;
          const exactLikeStr = entity?.likeCountIfLikedNumber || entity?.expandedLikeCountIfIndifferent?.content?.replace(/,/g, '');
          const exactLikeNum = exactLikeStr ? parseInt(exactLikeStr, 10) : 0;
          
          const btnTitle = likeVM.likeButtonViewModel?.likeButtonViewModel?.toggleButtonViewModel
            ?.toggleButtonViewModel?.defaultButtonViewModel?.buttonViewModel?.title;

          likeCountStr = shortLike || btnTitle || likeCountStr;
          if (!isNaN(exactLikeNum) && exactLikeNum > 0) {
            rawLikeCount = exactLikeNum;
          } else if (likeCountStr) {
            rawLikeCount = parseCount(likeCountStr);
          }
        } else {
          const likeBtn =
            actions[0]?.segmentedLikeDislikeButtonRenderer?.likeButton?.toggleButtonRenderer;
          const rawLikeTitle = likeBtn?.title || likeBtn?.defaultText?.simpleText || '';
          if (rawLikeTitle) {
            likeCountStr = rawLikeTitle;
            rawLikeCount = parseCount(rawLikeTitle);
          }
        }
      }

      // 3. Extract author avatar, subscribers, and channel metadata from secondary renderer
      const secondary = results?.find((c: any) => c.videoSecondaryInfoRenderer)?.videoSecondaryInfoRenderer;
      const owner = secondary?.owner?.videoOwnerRenderer;
      if (owner) {
        channelThumbnailUrl = owner.thumbnail?.thumbnails?.[0]?.url || channelThumbnailUrl;
        subscriberCount =
          owner.subscriberCountText?.runs?.[0]?.text ||
          owner.subscriberCountText?.simpleText ||
          subscriberCount;
        if (owner.title?.runs?.[0]?.text) {
          channelTitle = owner.title.runs[0].text;
        }
        if (owner.navigationEndpoint?.browseEndpoint?.browseId) {
          channelId = owner.navigationEndpoint.browseEndpoint.browseId;
        }
      }

      // Extract author avatar from channel renderer if available
      const secondaryResults =
        nextData.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results;
      if (Array.isArray(secondaryResults)) {
        for (const item of secondaryResults) {
          // 1. Modern lockupViewModel
          if (item.lockupViewModel) {
            const lvm = item.lockupViewModel;
            const relId = lvm.contentId;
            const meta = lvm.metadata?.lockupMetadataViewModel;
            const relTitle = meta?.title?.content || '';
            const relChannel = meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || '';
            const relAvatar = meta?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources?.[0]?.url || '';
            const relViews = meta?.metadata?.contentMetadataViewModel?.metadataRows?.[1]?.metadataParts?.[0]?.text?.content || '';
            const relPublished = meta?.metadata?.contentMetadataViewModel?.metadataRows?.[1]?.metadataParts?.[1]?.text?.content || 'Recently';
            const relDuration = lvm.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text || '';
            const relThumb = lvm.contentImage?.thumbnailViewModel?.image?.sources?.[0]?.url || `https://i.ytimg.com/vi/${relId}/hqdefault.jpg`;

            if (relId && relTitle) {
              relatedVideos.push({
                id: relId,
                title: decodeHtmlEntities(relTitle),
                description: '',
                thumbnailUrl: relThumb,
                channelId: '',
                channelTitle: decodeHtmlEntities(relChannel),
                channelThumbnailUrl: relAvatar,
                viewCount: relViews ? `${relViews} views` : '',
                publishedAt: relPublished,
                duration: relDuration,
              });
            }
          } else if (item.compactVideoRenderer) {
            // 2. Classic compactVideoRenderer
            const vr = item.compactVideoRenderer;
            const relId = vr.videoId;
            const relTitle = vr.title?.simpleText || vr.title?.runs?.[0]?.text || '';
            const relChannel = vr.shortBylineText?.runs?.[0]?.text || '';
            const relViews = vr.viewCountText?.simpleText || '';
            const relPublished = vr.publishedTimeText?.simpleText || 'Recently';
            const relDuration = vr.lengthText?.simpleText || '';
            const relThumb = vr.thumbnail?.thumbnails?.[vr.thumbnail.thumbnails.length - 1]?.url || `https://i.ytimg.com/vi/${relId}/hqdefault.jpg`;
            const relAvatar = vr.channelThumbnail?.thumbnails?.[0]?.url || '';

            if (relId && relTitle) {
              relatedVideos.push({
                id: relId,
                title: decodeHtmlEntities(relTitle),
                description: '',
                thumbnailUrl: relThumb,
                channelId: vr.shortBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || '',
                channelTitle: decodeHtmlEntities(relChannel),
                channelThumbnailUrl: relAvatar,
                viewCount: relViews,
                publishedAt: relPublished,
                duration: relDuration,
              });
            }
          }
        }
      }
    }
  } catch (nextErr) {
    console.warn('[VideoDetails API] Next endpoint error:', nextErr);
  }

  // 3. Fallback to Official Google YouTube Data API if needed
  if (!description || !viewCountStr || !likeCountStr) {
    const auth = await getValidAccessToken(req, res);
    const config = getConfig(req.headers.host);
    const apiKey = config.youtubeApiKey;

    if (auth?.accessToken || apiKey) {
      try {
        const params = new URLSearchParams({
          part: 'snippet,statistics,contentDetails',
          id: videoId,
        });
        if (!auth?.accessToken && apiKey) {
          params.set('key', apiKey);
        }
        const headers: Record<string, string> = {};
        if (auth?.accessToken) {
          headers.Authorization = `Bearer ${auth.accessToken}`;
        }

        const apiRes = await fetch(`${YOUTUBE_API_BASE}/videos?${params.toString()}`, { headers });
        if (apiRes.ok) {
          const apiData = await apiRes.json();
          const item = apiData.items?.[0];
          if (item) {
            if (!title) title = item.snippet?.title || '';
            if (!description) description = item.snippet?.description || '';
            if (!viewCountStr && item.statistics?.viewCount) {
              rawViewCount = parseInt(item.statistics.viewCount, 10);
              viewCountStr = formatViews(rawViewCount);
            }
            if (!likeCountStr && item.statistics?.likeCount) {
              rawLikeCount = parseInt(item.statistics.likeCount, 10);
              likeCountStr = formatViews(rawLikeCount).replace(/ views$/, '');
            }
            if (!channelId) channelId = item.snippet?.channelId || '';
            if (!channelTitle) channelTitle = item.snippet?.channelTitle || '';
            if (item.snippet?.publishedAt) publishedAt = item.snippet.publishedAt;
          }
        }
      } catch (officialErr) {
        console.warn('[VideoDetails API] Official API fallback error:', officialErr);
      }
    }
  }

  const finalDetails: VideoDetailedInfo = {
    id: videoId,
    title,
    description,
    viewCount: viewCountStr,
    rawViewCount,
    likeCount: likeCountStr || 'Like',
    rawLikeCount,
    channelId,
    channelTitle,
    channelThumbnailUrl,
    subscriberCount,
    publishedAt,
    relatedVideos: relatedVideos.slice(0, 16),
  };

  DETAILS_CACHE.set(videoId, {
    timestamp: now,
    data: finalDetails,
  });

  res.statusCode = 200;
  res.end(JSON.stringify({ details: finalDetails }));
}
