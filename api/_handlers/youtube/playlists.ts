import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';
import { fetchPlaylists } from '../../_lib/google.js';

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
    const data = await fetchPlaylists(auth.accessToken, pageToken);
    const playlists = (data.items || []).map((item: any) => ({
      id: item.id,
      title: item.snippet?.title || 'Untitled Playlist',
      description: item.snippet?.description || '',
      thumbnailUrl:
        item.snippet?.thumbnails?.maxres?.url ||
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        '',
      itemCount: item.contentDetails?.itemCount || 0,
      channelTitle: item.snippet?.channelTitle || '',
      publishedAt: item.snippet?.publishedAt || '',
    }));

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        playlists,
        nextPageToken: data.nextPageToken,
        pageInfo: data.pageInfo,
      })
    );
  } catch (err: any) {
    console.error('[YouTube API] Playlists fetch error:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'fetch_failed', message: err?.message || 'Failed to fetch playlists' }));
  }
}

