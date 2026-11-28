import { GoogleUserInfo, GoogleTokens } from './session.js';
import { AppConfig } from './config.js';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

export async function exchangeCodeForTokens(
  code: string,
  codeVerifier: string,
  redirectUri: string,
  config: AppConfig
): Promise<GoogleTokens> {
  const params: Record<string, string> = {
    code,
    client_id: config.googleClientId,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
  };

  if (config.googleClientSecret) {
    params.client_secret = config.googleClientSecret;
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Google token exchange failed (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (data.expires_in * 1000),
    scope: data.scope,
    token_type: data.token_type,
    id_token: data.id_token,
  };
}

export async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to fetch Google userinfo (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  return {
    id: data.sub,
    name: data.name || data.email?.split('@')[0] || 'Google User',
    email: data.email || '',
    avatarUrl: data.picture || '',
  };
}

export async function fetchUserChannelInfo(accessToken: string): Promise<Partial<GoogleUserInfo>> {
  try {
    const res = await fetch(`${YOUTUBE_API_BASE}/channels?part=snippet,statistics&mine=true`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      console.warn(`[Google] Failed to fetch channel info (${res.status})`);
      return {};
    }

    const data = await res.json();
    const item = data.items?.[0];
    if (!item) return {};

    return {
      channelId: item.id,
      channelTitle: item.snippet?.title,
      channelAvatar:
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url,
      subscriberCount: item.statistics?.subscriberCount,
      videoCount: item.statistics?.videoCount,
    };
  } catch (err) {
    console.warn('[Google] Error fetching YouTube channel info:', err);
    return {};
  }
}

export async function revokeGoogleToken(token: string): Promise<boolean> {
  try {
    const res = await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    return res.ok;
  } catch (err) {
    console.warn('[Google] Token revocation error:', err);
    return false;
  }
}

export interface SubscriptionDiagnostics {
  pageNumber: number;
  resultsPerPage: number;
  nextPageTokenPresent: boolean;
  totalSubscriptionsRetrieved: number;
}

export async function fetchSubscriptions(accessToken: string, pageToken?: string) {
  const params = new URLSearchParams({
    part: 'snippet,contentDetails',
    mine: 'true',
    maxResults: '50',
    order: 'alphabetical',
    ...(pageToken ? { pageToken } : {}),
  });

  const res = await fetch(`${YOUTUBE_API_BASE}/subscriptions?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to fetch subscriptions (${res.status}): ${errorText}`);
  }

  return res.json();
}

export async function fetchAllSubscriptions(
  accessToken: string,
  onPageDiagnostics?: (diag: SubscriptionDiagnostics) => void
): Promise<any[]> {
  let allItems: any[] = [];
  let pageToken: string | undefined = undefined;
  let pageNumber = 1;
  const maxPages = 15; // Support up to 750 subscriptions

  do {
    const data = await fetchSubscriptions(accessToken, pageToken);
    const items = data.items || [];
    allItems = allItems.concat(items);
    const hasNext = Boolean(data.nextPageToken);

    onPageDiagnostics?.({
      pageNumber,
      resultsPerPage: items.length,
      nextPageTokenPresent: hasNext,
      totalSubscriptionsRetrieved: allItems.length,
    });

    pageToken = data.nextPageToken;
    pageNumber++;
  } while (pageToken && pageNumber <= maxPages);

  return allItems;
}

export async function fetchPlaylists(accessToken: string, pageToken?: string) {
  const params = new URLSearchParams({
    part: 'snippet,contentDetails',
    mine: 'true',
    maxResults: '50',
    ...(pageToken ? { pageToken } : {}),
  });

  const res = await fetch(`${YOUTUBE_API_BASE}/playlists?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to fetch playlists (${res.status}): ${errorText}`);
  }

  return res.json();
}

export async function fetchPlaylistItems(accessToken: string, playlistId: string, pageToken?: string) {
  const params = new URLSearchParams({
    part: 'snippet,contentDetails',
    playlistId,
    maxResults: '50',
    ...(pageToken ? { pageToken } : {}),
  });

  const res = await fetch(`${YOUTUBE_API_BASE}/playlistItems?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to fetch playlist items (${res.status}): ${errorText}`);
  }

  return res.json();
}

export async function fetchLikedVideos(accessToken: string, pageToken?: string) {
  const params = new URLSearchParams({
    part: 'snippet,contentDetails,statistics',
    myRating: 'like',
    maxResults: '50',
    ...(pageToken ? { pageToken } : {}),
  });

  const res = await fetch(`${YOUTUBE_API_BASE}/videos?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to fetch liked videos (${res.status}): ${errorText}`);
  }

  return res.json();
}

