import type { IncomingMessage, ServerResponse } from 'http';
import authLogin from './auth/login';
import authCallback from './auth/callback';
import authSession from './auth/session';
import authSwitch from './auth/switch';
import authLogout from './auth/logout';
import authDisconnect from './auth/disconnect';
import ytSubscriptions from './youtube/subscriptions';
import ytPlaylists from './youtube/playlists';
import ytPlaylistItems from './youtube/playlist-items';
import ytLiked from './youtube/liked';
import ytChannel from './youtube/channel';
import ytChannelVideos from './youtube/channel-videos';
import ytSubscriptionsFeed from './youtube/subscriptions-feed';
import ytSearch from './youtube/search';
import ytSuggest from './youtube/suggest';
import ytComments from './youtube/comments';
import ytVideoDetails from './youtube/video-details';
import behaviouralSync from './behavioural/sync';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '');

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

