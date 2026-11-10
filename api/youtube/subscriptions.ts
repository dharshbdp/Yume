import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../_lib/session';
import { fetchSubscriptions } from '../_lib/google';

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
    const data = await fetchSubscriptions(auth.accessToken, pageToken);
    const subscriptions = (data.items || []).map((item: any) => ({
      id: item.id,
      channelId: item.snippet?.resourceId?.channelId || item.id,
      title: item.snippet?.title || 'Unknown Channel',
      description: item.snippet?.description || '',
      thumbnailUrl:
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        '',
      totalItemCount: item.contentDetails?.totalItemCount || 0,
    }));

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        subscriptions,
        nextPageToken: data.nextPageToken,
        pageInfo: data.pageInfo,
      })
    );
  } catch (err: any) {
    console.error('[YouTube API] Subscriptions fetch error:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'fetch_failed', message: err?.message || 'Failed to fetch subscriptions' }));
  }
}

