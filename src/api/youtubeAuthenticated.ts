import { Video, YouTubeSubscription, YouTubePlaylist, GoogleUser } from '../types';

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
  const url = new URL('/api/youtube/subscriptions', window.location.origin);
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
  const url = new URL('/api/youtube/playlists', window.location.origin);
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
  const url = new URL('/api/youtube/playlist-items', window.location.origin);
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
  const url = new URL('/api/youtube/liked', window.location.origin);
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
  const url = new URL('/api/youtube/channel', window.location.origin);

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
  const url = new URL('/api/youtube/channel-videos', window.location.origin);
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
  const url = new URL('/api/youtube/subscriptions-feed', window.location.origin);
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



