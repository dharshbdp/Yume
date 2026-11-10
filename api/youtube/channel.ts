import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../_lib/session';
import { fetchUserChannelInfo } from '../_lib/google';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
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

