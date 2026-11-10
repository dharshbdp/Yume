export type ContentKind = 'long_form' | 'short' | 'live' | 'upcoming' | 'playlist' | 'channel' | 'unknown';

export interface Video {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  channelId: string;
  channelTitle: string;
  channelThumbnailUrl?: string;
  publishedAt: string;
  viewCount?: string;
  duration?: string;
  durationSeconds?: number;
  likeCount?: string;
  contentKind?: ContentKind;
  liveBroadcastContent?: 'live' | 'upcoming' | 'none';
}

export interface WatchHistoryItem extends Video {
  watchedAt: number; // Timestamp
  progress?: number; // In seconds
}

export interface GoogleUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  channelId?: string;
  channelTitle?: string;
  channelAvatar?: string;
  subscriberCount?: string;
  videoCount?: string;
}

export interface YouTubeSubscription {
  id: string;
  channelId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  totalItemCount?: number;
}

export interface YouTubePlaylist {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  itemCount: number;
  channelTitle: string;
  publishedAt: string;
}

export interface LocalPlaylist {
  id: string;
  title: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  videoIds: string[];
  videos: Video[];
}

export type Category = 
  | 'All'
  | 'Design'
  | 'Cinema'
  | 'Architecture'
  | 'Technology'
  | 'Music'
  | 'Documentary'
  | 'Philosophy'
  | 'Photography';

export type SearchSortFilter = 'relevance' | 'date' | 'viewCount';

export type Screen = 'home' | 'shorts' | 'subscriptions' | 'search' | 'library';

export type LibraryTab = 'history' | 'saved' | 'liked' | 'playlists' | 'subscriptions';

export type SearchTypeFilter = 'all' | 'video' | 'channel' | 'playlist';
export type SearchDurationFilter = 'any' | 'short' | 'medium' | 'long';

export interface SearchFilters {
  sortBy?: SearchSortFilter;
  type?: SearchTypeFilter;
  duration?: SearchDurationFilter;
}
