import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

interface VideoSearchResult {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  channelId: string;
  channelTitle: string;
  channelThumbnailUrl?: string;
  publishedAt: string;
  duration?: string;
  durationSeconds?: number;
  viewCount?: string;
  likeCount?: string;
  contentKind: 'long_form' | 'short' | 'live' | 'upcoming' | 'playlist' | 'channel' | 'unknown';
  liveBroadcastContent?: 'live' | 'upcoming' | 'none';
}

function parseDurationText(text?: string): { duration: string; durationSeconds: number } {
  if (!text) return { duration: '', durationSeconds: 0 };
  const parts = text.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some(isNaN)) return { duration: text, durationSeconds: 0 };

  let seconds = 0;
  if (parts.length === 3) {
    seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    seconds = parts[0] * 60 + parts[1];
  } else if (parts.length === 1) {
    seconds = parts[0];
  }

  return { duration: text, durationSeconds: seconds };
}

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

function decodeHtmlEntities(str?: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    });
}

function normalizeThumbnail(url?: string, videoId?: string): string {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
  }
  const trimmed = url.trim();
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

interface CacheEntry {
  timestamp: number;
  data: {
    videos: VideoSearchResult[];
    nextPageToken?: string;
    source: string;
  };
}

const SEARCH_CACHE = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes TTL

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const q = url.searchParams.get('q') || '';
  const typeParam = url.searchParams.get('type') || 'all'; // 'all' | 'video' | 'channel' | 'playlist'
  const durationParam = url.searchParams.get('duration') || url.searchParams.get('videoDuration') || 'any'; // 'short' | 'medium' | 'long' | 'any'
  const sortBy = url.searchParams.get('sortBy') || url.searchParams.get('order') || 'relevance';
  const pageToken = url.searchParams.get('pageToken') || undefined;

  res.setHeader('Content-Type', 'application/json');

  if (!q.trim()) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'missing_query', message: 'Search query "q" is required.' }));
    return;
  }

  // Check cache
  const cacheKey = `${q.trim().toLowerCase()}_${typeParam}_${durationParam}_${sortBy}_${pageToken || ''}`;
  const cached = SEARCH_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    res.statusCode = 200;
    res.end(JSON.stringify(cached.data));
    return;
  }

  // 1. Check for authenticated user token or server/header API key
  const auth = await getValidAccessToken(req, res).catch(() => null);
  const headerKey = (req.headers['x-youtube-api-key'] as string) || '';
  const envKey = process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY || '';
  const apiKey = (headerKey && headerKey.trim()) || (envKey && envKey.trim()) || '';

  // Attempt official YouTube Data API v3 if OAuth access token or API key is available
  if (auth?.accessToken || apiKey) {
    try {
      const searchParams = new URLSearchParams({
        part: 'snippet',
        maxResults: '20',
        q: q.trim(),
        order: sortBy === 'date' ? 'date' : sortBy === 'viewCount' ? 'viewCount' : 'relevance',
        ...(pageToken ? { pageToken } : {}),
      });

      if (auth?.accessToken) {
        // Authenticated with Bearer token
      } else {
        searchParams.set('key', apiKey);
      }

      // Handle type constraints
      if (typeParam === 'video') {
        searchParams.set('type', 'video');
        searchParams.set('videoEmbeddable', 'true');
        if (durationParam && durationParam !== 'any') {
          searchParams.set('videoDuration', durationParam);
        }
      } else if (typeParam === 'channel') {
        searchParams.set('type', 'channel');
      } else if (typeParam === 'playlist') {
        searchParams.set('type', 'playlist');
      } else {
        // 'all'
        searchParams.set('type', 'video,channel,playlist');
        if (durationParam && durationParam !== 'any') {
          // If duration constraint given for 'all', restrict to video to prevent API 400
          searchParams.set('type', 'video');
          searchParams.set('videoDuration', durationParam);
        }
      }

      const headers: Record<string, string> = { Accept: 'application/json' };
      if (auth?.accessToken) {
        headers['Authorization'] = `Bearer ${auth.accessToken}`;
      }

      const apiRes = await fetch(`${YOUTUBE_API_BASE}/search?${searchParams.toString()}`, { headers });
      if (apiRes.ok) {
        const data = await apiRes.json();
        const rawItems = data.items || [];

        // Collect video IDs for enrichment
        const videoIds: string[] = [];
        const initialResults: VideoSearchResult[] = rawItems.map((item: any) => {
          const kind = item.id?.kind;
          const id = item.id?.videoId || item.id?.channelId || item.id?.playlistId || item.id;
          let contentKind: VideoSearchResult['contentKind'] = 'unknown';

          if (kind === 'youtube#channel') {
            contentKind = 'channel';
          } else if (kind === 'youtube#playlist') {
            contentKind = 'playlist';
          } else if (kind === 'youtube#video') {
            contentKind = 'long_form';
            videoIds.push(id);
          }

          const thumbCandidate =
            item.snippet?.thumbnails?.high?.url ||
            item.snippet?.thumbnails?.medium?.url ||
            item.snippet?.thumbnails?.default?.url;

          return {
            id,
            title: decodeHtmlEntities(item.snippet?.title || ''),
            description: decodeHtmlEntities(item.snippet?.description || ''),
            thumbnailUrl: normalizeThumbnail(thumbCandidate, id),
            channelId: item.snippet?.channelId || id,
            channelTitle: decodeHtmlEntities(item.snippet?.channelTitle || item.snippet?.title || ''),
            publishedAt: item.snippet?.publishedAt || '',
            contentKind,
            liveBroadcastContent: item.snippet?.liveBroadcastContent as 'live' | 'upcoming' | 'none' | undefined,
          };
        });

        // Enrich video statistics & exact durations if video items exist
        if (videoIds.length > 0) {
          try {
            const enrichParams = new URLSearchParams({
              part: 'contentDetails,statistics,snippet',
              id: videoIds.join(','),
            });
            if (!auth?.accessToken) {
              enrichParams.set('key', apiKey);
            }
            const enrichRes = await fetch(`${YOUTUBE_API_BASE}/videos?${enrichParams.toString()}`, { headers });
            if (enrichRes.ok) {
              const enrichData = await enrichRes.json();
              const enrichMap = new Map<string, any>();
              for (const item of enrichData.items || []) {
                enrichMap.set(item.id, item);
              }

              for (const r of initialResults) {
                if (enrichMap.has(r.id)) {
                  const item = enrichMap.get(r.id);
                  const rawIso = item.contentDetails?.duration;
                  const durationSeconds = parseIsoDuration(rawIso);
                  r.duration = formatDurationSeconds(durationSeconds);
                  r.durationSeconds = durationSeconds;
                  const viewNum = item.statistics?.viewCount ? parseInt(item.statistics.viewCount, 10) : 0;
                  if (viewNum > 0) {
                    r.viewCount = viewNum >= 1_000_000 
                      ? `${(viewNum / 1_000_000).toFixed(1)}M views` 
                      : viewNum >= 1_000 
                      ? `${(viewNum / 1_000).toFixed(1)}K views` 
                      : `${viewNum} views`;
                  }
                  const live = item.snippet?.liveBroadcastContent;
                  if (live === 'live') {
                    r.contentKind = 'live';
                  } else if (live === 'upcoming') {
                    r.contentKind = 'upcoming';
                  } else if (durationSeconds > 0 && durationSeconds <= 60) {
                    r.contentKind = 'short';
                  } else if (durationSeconds > 60) {
                    r.contentKind = 'long_form';
                  }
                }
              }
            }
          } catch (enrichErr) {
            console.warn('[Search API] Video enrichment failed:', enrichErr);
          }
        }

        const responseData = {
          videos: initialResults,
          nextPageToken: data.nextPageToken,
          source: auth?.accessToken ? 'google_oauth' : 'youtube_api_key',
        };
        SEARCH_CACHE.set(cacheKey, { timestamp: Date.now(), data: responseData });
        res.statusCode = 200;
        res.end(JSON.stringify(responseData));
        return;
      } else {
        console.warn(`[Search API] Official YouTube search returned status ${apiRes.status}. Using high-fidelity web search fallback.`);
      }
    } catch (apiErr) {
      console.warn('[Search API] Error calling official YouTube API:', apiErr);
    }
  }

  // 2. High-fidelity Web Search Fallback
  // Parses genuine live YouTube search results when no API key or token is available
  try {
    let webRes: Response | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        webRes = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q.trim())}`, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            'Cookie': 'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg; CONSENT=PENDING+999;',
          },
        });
        if (webRes && webRes.ok) break;
      } catch (fetchErr) {
        if (attempt === 2) throw fetchErr;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }

    if (!webRes || !webRes.ok) {
      throw new Error(`YouTube web search failed with HTTP ${webRes?.status || 500}`);
    }

    const html = await webRes.text();
    const match = html.match(/var ytInitialData = ({.*?});<\/script>/);
    if (!match) {
      throw new Error('Could not parse ytInitialData from YouTube web response');
    }

    const ytData = JSON.parse(match[1]);
    const sections =
      ytData.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

    const parsedResults: VideoSearchResult[] = [];

    for (const section of sections) {
      const contents = section.itemSectionRenderer?.contents || [];
      for (const item of contents) {
        // 1. YouTube Grid Shelf / Shorts Lockup View Model (Shorts carousel)
        if (item.gridShelfViewModel?.contents && (typeParam === 'all' || typeParam === 'video' || durationParam === 'short')) {
          for (const c of item.gridShelfViewModel.contents) {
            const m = c.shortsLockupViewModel;
            if (m) {
              const videoId = m.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId || m.entityId?.replace('shorts-shelf-item-', '');
              if (videoId && !parsedResults.some((r) => r.id === videoId)) {
                parsedResults.push({
                  id: videoId,
                  title: decodeHtmlEntities(m.overlayMetadata?.primaryText?.content || 'Short'),
                  description: '',
                  thumbnailUrl: normalizeThumbnail(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, videoId),
                  channelId: 'youtube_shorts_creator',
                  channelTitle: 'YouTube Shorts',
                  publishedAt: 'Recently uploaded',
                  duration: '0:30',
                  durationSeconds: 30,
                  viewCount: m.overlayMetadata?.secondaryText?.content || 'Short',
                  contentKind: 'short',
                  liveBroadcastContent: 'none',
                });
              }
            }
          }
        }

        // 2. YouTube Reel Shelf Renderer
        if (item.reelShelfRenderer?.items && (typeParam === 'all' || typeParam === 'video' || durationParam === 'short')) {
          for (const r of item.reelShelfRenderer.items) {
            const m = r.reelItemRenderer;
            if (m?.videoId && !parsedResults.some((p) => p.id === m.videoId)) {
              const thumb = m.thumbnail?.thumbnails?.[m.thumbnail.thumbnails.length - 1]?.url;
              parsedResults.push({
                id: m.videoId,
                title: decodeHtmlEntities(m.headline?.simpleText || 'Short'),
                description: '',
                thumbnailUrl: normalizeThumbnail(thumb, m.videoId),
                channelId: 'youtube_shorts_creator',
                channelTitle: 'YouTube Shorts',
                publishedAt: 'Recently uploaded',
                duration: '0:30',
                durationSeconds: 30,
                viewCount: m.viewCountText?.simpleText || 'Short',
                contentKind: 'short',
                liveBroadcastContent: 'none',
              });
            }
          }
        }

        // 3. YouTube Video Renderer
        if (item.videoRenderer) {
          const v = item.videoRenderer;
          const { duration, durationSeconds } = parseDurationText(v.lengthText?.simpleText);
          const rawTitle = v.title?.runs?.[0]?.text || '';
          const isShort =
            (durationSeconds > 0 && durationSeconds <= 60) ||
            Boolean(v.navigationEndpoint?.reelWatchEndpoint) ||
            rawTitle.toLowerCase().includes('#shorts');

          const isLive = Boolean(v.badges?.some((b: any) => b.metadataBadgeRenderer?.style === 'BADGE_STYLE_TYPE_LIVE_NOW'));
          const isUpcoming = Boolean(v.upcomingEventData);

          let contentKind: VideoSearchResult['contentKind'] = 'long_form';
          if (isLive) contentKind = 'live';
          else if (isUpcoming) contentKind = 'upcoming';
          else if (isShort) contentKind = 'short';

          // Apply type filter if requested
          if (typeParam === 'channel' || typeParam === 'playlist') continue;

          // Apply duration filter if requested
          if (durationParam === 'short' && durationSeconds > 240) continue;
          if (durationParam === 'medium' && (durationSeconds <= 240 || durationSeconds > 1200)) continue;
          if (durationParam === 'long' && durationSeconds <= 1200) continue;

          const thumb = v.thumbnail?.thumbnails?.[v.thumbnail.thumbnails.length - 1]?.url;
          const rawDesc = v.detailedMetadataSnippets?.[0]?.snippetText?.runs?.map((r: any) => r.text).join('') || '';
          const channelAvatar =
            v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url ||
            v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[
              v.channelThumbnailSupportedRenderers.channelThumbnailWithLinkRenderer.thumbnail.thumbnails.length - 1
            ]?.url ||
            '';

          parsedResults.push({
            id: v.videoId,
            title: decodeHtmlEntities(rawTitle),
            description: decodeHtmlEntities(rawDesc),
            thumbnailUrl: normalizeThumbnail(thumb, v.videoId),
            channelId: v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || 'unknown_channel',
            channelTitle: decodeHtmlEntities(v.ownerText?.runs?.[0]?.text || ''),
            channelThumbnailUrl: channelAvatar,
            publishedAt: v.publishedTimeText?.simpleText || 'Recently uploaded',
            duration,
            durationSeconds,
            viewCount: v.viewCountText?.simpleText || '',
            contentKind,
            liveBroadcastContent: isLive ? 'live' : isUpcoming ? 'upcoming' : 'none',
          });
        } else if (item.channelRenderer && (typeParam === 'all' || typeParam === 'channel')) {
          const c = item.channelRenderer;
          const thumb = c.thumbnail?.thumbnails?.[c.thumbnail.thumbnails.length - 1]?.url;
          parsedResults.push({
            id: c.channelId,
            title: decodeHtmlEntities(c.title?.simpleText || ''),
            description: decodeHtmlEntities(c.descriptionSnippet?.runs?.map((r: any) => r.text).join('') || ''),
            thumbnailUrl: normalizeThumbnail(thumb, c.channelId),
            channelId: c.channelId,
            channelTitle: decodeHtmlEntities(c.title?.simpleText || ''),
            publishedAt: '',
            viewCount: c.videoCountText?.simpleText || c.subscriberCountText?.simpleText || 'Channel',
            contentKind: 'channel',
          });
        } else if (item.playlistRenderer && (typeParam === 'all' || typeParam === 'playlist')) {
          const p = item.playlistRenderer;
          const thumb = p.thumbnails?.[0]?.thumbnails?.[0]?.url;
          parsedResults.push({
            id: p.playlistId,
            title: decodeHtmlEntities(p.title?.simpleText || ''),
            description: '',
            thumbnailUrl: normalizeThumbnail(thumb, p.playlistId),
            channelId: 'playlist_creator',
            channelTitle: decodeHtmlEntities(p.longBylineText?.runs?.[0]?.text || 'YouTube Playlist'),
            publishedAt: '',
            viewCount: `${p.videoCount || ''} videos`,
            contentKind: 'playlist',
          });
        }
      }
    }

    const responseData = {
      videos: parsedResults,
      source: 'youtube_live_web',
    };
    SEARCH_CACHE.set(cacheKey, { timestamp: Date.now(), data: responseData });
    res.statusCode = 200;
    res.end(JSON.stringify(responseData));
  } catch (err: any) {
    console.error('[Search API Error]:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'search_failed', message: err?.message || 'Failed to search YouTube.' }));
  }
}
