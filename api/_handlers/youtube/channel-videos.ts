import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const channelId = url.searchParams.get('channelId');

  res.setHeader('Content-Type', 'application/json');

  if (!channelId) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'missing_channel_id', message: 'channelId parameter is required.' }));
    return;
  }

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
    // YouTube convention: channel ID starting with "UC" has uploads playlist starting with "UU"
    let uploadsPlaylistId = channelId.startsWith('UC')
      ? 'UU' + channelId.slice(2)
      : null;

    // If channel doesn't follow UC convention or direct fetch fails, lookup the channel's uploads playlist ID
    if (!uploadsPlaylistId) {
      const channelRes = await fetch(
        `${YOUTUBE_API_BASE}/channels?part=contentDetails&id=${encodeURIComponent(channelId)}`,
        { headers: { Authorization: `Bearer ${auth.accessToken}` } }
      );
      if (channelRes.ok) {
        const channelData = await channelRes.json();
        uploadsPlaylistId = channelData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads || null;
      }
    }

    if (!uploadsPlaylistId) {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'uploads_not_found', message: 'Could not find uploads for this channel.' }));
      return;
    }

    const playlistRes = await fetch(
      `${YOUTUBE_API_BASE}/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
        uploadsPlaylistId
      )}&maxResults=24`,
      { headers: { Authorization: `Bearer ${auth.accessToken}` } }
    );

    if (!playlistRes.ok) {
      // Fallback: look up channel directly in case UU heuristic failed
      const channelRes = await fetch(
        `${YOUTUBE_API_BASE}/channels?part=contentDetails&id=${encodeURIComponent(channelId)}`,
        { headers: { Authorization: `Bearer ${auth.accessToken}` } }
      );
      if (channelRes.ok) {
        const channelData = await channelRes.json();
        const realUploadsId = channelData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
        if (realUploadsId && realUploadsId !== uploadsPlaylistId) {
          const retryRes = await fetch(
            `${YOUTUBE_API_BASE}/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
              realUploadsId
            )}&maxResults=24`,
            { headers: { Authorization: `Bearer ${auth.accessToken}` } }
          );
          if (retryRes.ok) {
            const retryData = await retryRes.json();
            const videos = (retryData.items || [])
              .filter((item: any) => item.contentDetails?.videoId)
              .map((item: any) => ({
                id: item.contentDetails.videoId,
                title: item.snippet?.title || 'YouTube Video',
                description: item.snippet?.description || '',
                thumbnailUrl:
                  item.snippet?.thumbnails?.maxres?.url ||
                  item.snippet?.thumbnails?.high?.url ||
                  item.snippet?.thumbnails?.medium?.url ||
                  `https://i.ytimg.com/vi/${item.contentDetails.videoId}/hqdefault.jpg`,
                channelId,
                channelTitle: item.snippet?.channelTitle || 'YouTube Creator',
                publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || '',
              }));

            res.statusCode = 200;
            res.end(JSON.stringify({ videos }));
            return;
          }
        }
      }

      res.statusCode = 200;
      res.end(JSON.stringify({ videos: [] }));
      return;
    }

    const playlistData = await playlistRes.json();
    const videos = (playlistData.items || [])
      .filter((item: any) => item.contentDetails?.videoId)
      .map((item: any) => ({
        id: item.contentDetails.videoId,
        title: item.snippet?.title || 'YouTube Video',
        description: item.snippet?.description || '',
        thumbnailUrl:
          item.snippet?.thumbnails?.maxres?.url ||
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${item.contentDetails.videoId}/hqdefault.jpg`,
        channelId,
        channelTitle: item.snippet?.channelTitle || 'YouTube Creator',
        publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || '',
      }));

    res.statusCode = 200;
    res.end(JSON.stringify({ videos }));
  } catch (err: any) {
    console.error('[YouTube API] Channel videos fetch error:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'fetch_failed', message: err?.message || 'Failed to fetch channel videos' }));
  }
}

