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
  likeCount?: string;
}

export interface WatchHistoryItem extends Video {
  watchedAt: number; // Timestamp
  progress?: number; // In seconds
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

export type Screen = 'home' | 'search' | 'library';

export interface SearchFilters {
  sortBy: SearchSortFilter;
}

