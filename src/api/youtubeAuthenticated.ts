import { Video, YouTubeSubscription, YouTubePlaylist, GoogleUser } from '../types';

function getBaseOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://127.0.0.1:3000';
}

export interface SubscriptionsResponse {
  subscriptions: YouTubeSubscription[];
  nextPageToken?: string;
  totalCount?: number;
  cached?: boolean;
  pageInfo?: {
    totalResults: number;
    resultsPerPage: number;
  };
}

export interface PlaylistsResponse {
  playlists: YouTubePlaylist[];
  nextPageToken?: string;
  pageInfo?: {
    totalResults: number;
    resultsPerPage: number;
  };
}

export interface PlaylistVideosResponse {
  videos: Video[];
  nextPageToken?: string;
  pageInfo?: {
    totalResults: number;
    resultsPerPage: number;
  };
}

export interface LikedVideosResponse {
  videos: Video[];
  nextPageToken?: string;
  pageInfo?: {
    totalResults: number;
    resultsPerPage: number;
  };
}

export async function fetchMySubscriptions(pageToken?: string, refresh = false): Promise<SubscriptionsResponse> {
  const url = new URL('/api/youtube/subscriptions', getBaseOrigin());
  if (pageToken) url.searchParams.set('pageToken', pageToken);
  if (refresh) url.searchParams.set('refresh', 'true');

  const res = await fetch(url.toString(), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to fetch subscriptions (${res.status})`);
  }

  const data = await res.json();
  console.log('[Subscriptions API Diagnostics]', {
    totalSubscriptionsRetrieved: data.subscriptions?.length || 0,
    cached: Boolean(data.cached),
  });

  return data;
}

export async function fetchMyPlaylists(pageToken?: string): Promise<PlaylistsResponse> {
  const url = new URL('/api/youtube/playlists', getBaseOrigin());
  if (pageToken) url.searchParams.set('pageToken', pageToken);

  const res = await fetch(url.toString(), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to fetch playlists (${res.status})`);
  }

  return res.json();
}

export async function fetchPlaylistVideos(playlistId: string, pageToken?: string): Promise<PlaylistVideosResponse> {
  const url = new URL('/api/youtube/playlist-items', getBaseOrigin());
  url.searchParams.set('playlistId', playlistId);
  if (pageToken) url.searchParams.set('pageToken', pageToken);

  const res = await fetch(url.toString(), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to fetch playlist items (${res.status})`);
  }

  return res.json();
}

export async function fetchMyLikedVideos(pageToken?: string): Promise<LikedVideosResponse> {
  const url = new URL('/api/youtube/liked', getBaseOrigin());
  if (pageToken) url.searchParams.set('pageToken', pageToken);

  const res = await fetch(url.toString(), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to fetch liked videos (${res.status})`);
  }

  return res.json();
}

export async function fetchMyChannelProfile(): Promise<{ channel: Partial<GoogleUser> }> {
  const url = new URL('/api/youtube/channel', getBaseOrigin());

  const res = await fetch(url.toString(), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to fetch channel profile (${res.status})`);
  }

  return res.json();
}

export async function fetchChannelVideos(channelId: string): Promise<{ videos: Video[] }> {
  const url = new URL('/api/youtube/channel-videos', getBaseOrigin());
  url.searchParams.set('channelId', channelId);

  const res = await fetch(url.toString(), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to fetch channel videos (${res.status})`);
  }

  return res.json();
}

export async function fetchSubscriptionsFeed(refresh = false): Promise<{ videos: Video[]; cached: boolean; count: number }> {
  const url = new URL('/api/youtube/subscriptions-feed', getBaseOrigin());
  if (refresh) url.searchParams.set('refresh', 'true');

  const res = await fetch(url.toString(), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to fetch subscriptions feed (${res.status})`);
  }

  return res.json();
}



