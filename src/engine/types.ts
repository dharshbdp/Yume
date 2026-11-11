import { Video, WatchHistoryItem, Category } from '../types';
import { SessionInterestSummary, AggregateBehaviouralMetrics } from './sessionIntelligence';

export interface UserInterestProfile {
  accountId: string; // 'guest' or Google User ID
  categoryWeights: Record<string, number>; // e.g. { Cinema: 1.5, Technology: 0.8 }
  channelAffinity: Record<string, number>; // channelId -> affinity weight
  watchedVideoIds: Set<string>;
  savedVideoIds: Set<string>;
  subscribedChannelIds: Set<string>;
  notInterestedVideoIds: Set<string>;
  hiddenChannelIds: Set<string>;
  boostedKeywords: Set<string>;
  abandonedVideoIds: Set<string>;
  replayedVideoIds: Set<string>;
  completedVideoIds: Set<string>;
  shortTermChannelAffinity: Record<string, number>;
  shortTermCategoryAffinity: Record<string, number>;
  sessionSummary?: SessionInterestSummary;
  referenceVideos?: Video[];
  abandonedTimestamps?: Record<string, number>;
  lastUpdated: number;
}

export interface RecommendationFeedback {
  notInterestedVideos: string[]; // video IDs
  hiddenChannels: string[]; // channel IDs
  boostedKeywords: string[]; // keywords / topics
  moreLikeThisVideos: string[]; // video IDs
}

export interface ScoredVideo {
  video: Video;
  score: number;
  isSubscribed: boolean;
  subscriptionBoost: number;
  channelAffinityBoost: number;
  categoryAffinityBoost: number;
  sessionBoost?: number;
  contentSimilarityBoost?: number;
  evergreenBoost?: number;
  isExploration?: boolean;
  reasons: string[];
}

export interface VideoProvenance {
  score: number;
  channelId?: string;
  isSubscribed: boolean;
  subscriptionBoost: number;
  channelAffinityBoost: number;
  categoryAffinityBoost: number;
  sessionBoost?: number;
  contentSimilarityBoost?: number;
  evergreenBoost?: number;
  isExploration?: boolean;
  reasons: string[];
}

export interface PipelineStageMetrics {
  retrievedCandidates: number;
  filteredCandidates: number;
  scoredCandidates: number;
  rerankedCandidates: number;
  explorationCandidatesCount: number;
  shelfEntropy: number;
  explorationRatio: number;
}

export interface CandidateDistributionDiagnostics {
  interestDiscoveryCount: number;
  topicDiscoveryCount: number;
  similarContentDiscoveryCount: number;
  newCreatorDiscoveryCount: number;
  popularTrendingDiscoveryCount: number;
  subscriptionCandidatesCount: number;
  totalCandidatesCount: number;
  shortsFilteredOutCount: number;
  unknownClassificationsCount: number;
  pipelineMetrics?: PipelineStageMetrics;
}

export interface RecommendationSections {
  forYou: Video[];
  fromSubscriptions: Video[];
  discoverNew: Video[];
  continueWatching: WatchHistoryItem[];
  exploreTopics: {
    category: Category;
    videos: Video[];
  }[];
  provenance?: Record<string, VideoProvenance>;
  subscriptionsCount?: number;
  distribution?: CandidateDistributionDiagnostics;
  sessionSummary?: SessionInterestSummary;
  behaviouralMetrics?: AggregateBehaviouralMetrics;
}

export type FeedbackAction = 'not_interested' | 'more_like_this' | 'hide_channel';
