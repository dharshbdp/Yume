import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';
import { fetchPlaylistItems } from '../../_lib/google.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const playlistId = url.searchParams.get('playlistId');
  const pageToken = url.searchParams.get('pageToken') || undefined;

  res.setHeader('Content-Type', 'application/json');

  if (!playlistId) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'missing_playlist_id', message: 'playlistId parameter is required.' }));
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
    const data = await fetchPlaylistItems(auth.accessToken, playlistId, pageToken);
    const videos = (data.items || [])
      .filter((item: any) => {
        // Exclude deleted or private videos without videoId
        const vid = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
        return !!vid && vid !== 'private' && item.snippet?.title !== 'Private video';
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
          channelId: item.snippet?.videoOwnerChannelId || item.snippet?.channelId || '',
          channelTitle: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || 'YouTube Creator',
          publishedAt: item.contentDetails?.videoPublishedAt || item.snippet?.publishedAt || '',
        };
      });

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        videos,
        nextPageToken: data.nextPageToken,
        pageInfo: data.pageInfo,
      })
    );
  } catch (err: any) {
    console.error('[YouTube API] Playlist items fetch error:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'fetch_failed', message: err?.message || 'Failed to fetch playlist items' }));
  }
}

