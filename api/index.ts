import type { IncomingMessage, ServerResponse } from 'http';
import { resolveRequestOrigin } from './_lib/config.js';
import authLogin from './_handlers/auth/login.js';
import authCallback from './_handlers/auth/callback.js';
import authSession from './_handlers/auth/session.js';
import authSwitch from './_handlers/auth/switch.js';
import authLogout from './_handlers/auth/logout.js';
import authDisconnect from './_handlers/auth/disconnect.js';
import ytSubscriptions from './_handlers/youtube/subscriptions.js';
import ytPlaylists from './_handlers/youtube/playlists.js';
import ytPlaylistItems from './_handlers/youtube/playlist-items.js';
import ytLiked from './_handlers/youtube/liked.js';
import ytChannel from './_handlers/youtube/channel.js';
import ytChannelVideos from './_handlers/youtube/channel-videos.js';
import ytSubscriptionsFeed from './_handlers/youtube/subscriptions-feed.js';
import ytSearch from './_handlers/youtube/search.js';
import ytSuggest from './_handlers/youtube/suggest.js';
import ytComments from './_handlers/youtube/comments.js';
import ytVideoDetails from './_handlers/youtube/video-details.js';
import behaviouralSync from './_handlers/behavioural/sync.js';

type QueryBag = IncomingMessage & { query?: Record<string, string | string[] | undefined> };

export default async function handler(req: QueryBag, res: ServerResponse): Promise<void> {
  const { host, proto } = resolveRequestOrigin(req);
  const incomingUrl = new URL(req.url || '/', `${proto}://${host}`);

  // Restore original /api/... path when invoked via Vercel rewrite (/api/:path* -> /api/index?__yume_path=:path*)
  const rawSubPath = incomingUrl.searchParams.get('__yume_path') ?? req.query?.__yume_path;
  if (rawSubPath !== undefined && rawSubPath !== null) {
    const joined = Array.isArray(rawSubPath) ? rawSubPath.join('/') : String(rawSubPath);
    const cleanSubPath = joined.replace(/^\/+/, '').replace(/\/+$/, '');
    const cleanParams = new URLSearchParams(incomingUrl.searchParams);
    cleanParams.delete('__yume_path');
    const qs = cleanParams.toString();
    req.url = cleanSubPath ? `/api/${cleanSubPath}${qs ? `?${qs}` : ''}` : `/api${qs ? `?${qs}` : ''}`;
  }

  const effectiveUrl = new URL(req.url || '/', `${proto}://${host}`);
  const pathname = effectiveUrl.pathname.replace(/\/+$/, '');

  switch (pathname) {
    case '/api/auth/login':
      return authLogin(req, res);
    case '/api/auth/callback':
      return authCallback(req, res);
    case '/api/auth/session':
      return authSession(req, res);
    case '/api/auth/switch':
      return authSwitch(req, res);
    case '/api/auth/logout':
      return authLogout(req, res);
    case '/api/auth/disconnect':
      return authDisconnect(req, res);
    case '/api/youtube/search':
      return ytSearch(req, res);
    case '/api/youtube/suggest':
      return ytSuggest(req, res);
    case '/api/youtube/subscriptions':
      return ytSubscriptions(req, res);
    case '/api/youtube/subscriptions-feed':
      return ytSubscriptionsFeed(req, res);
    case '/api/youtube/channel-videos':
      return ytChannelVideos(req, res);
    case '/api/youtube/playlists':
      return ytPlaylists(req, res);
    case '/api/youtube/playlist-items':
      return ytPlaylistItems(req, res);
    case '/api/youtube/liked':
      return ytLiked(req, res);
    case '/api/youtube/channel':
      return ytChannel(req, res);
    case '/api/youtube/comments':
      return ytComments(req, res);
    case '/api/youtube/video-details':
      return ytVideoDetails(req, res);
    case '/api/behavioural/sync':
      return behaviouralSync(req, res);
    default:
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'not_found', path: pathname }));
      return;
  }
}
