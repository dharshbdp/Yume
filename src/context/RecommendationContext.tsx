import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import { Video, Category } from '../types';
import {
  RecommendationSections,
  RecommendationFeedback,
  FeedbackAction,
  VideoProvenance,
  loadFeedback,
  recordFeedback,
  clearFeedback,
  buildUserProfile,
  generateRecommendationFeed,
  getCachedFeed,
  setCachedFeed,
  invalidateCachedFeed,
} from '../engine';
import { useAuth } from './AuthContext';
import { useStorage } from './StorageContext';
import { fetchMySubscriptions } from '../api/youtubeAuthenticated';

interface RecommendationContextType {
  feed: RecommendationSections | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  feedback: RecommendationFeedback;
  subscriptionsCount: number;
  refreshFeed: () => Promise<void>;
  provideFeedback: (action: FeedbackAction, video: Video) => Promise<void>;
  clearPersonalization: () => void;
  getProvenance: (videoId: string) => VideoProvenance | undefined;
}

const RecommendationContext = createContext<RecommendationContextType | undefined>(undefined);

export const RecommendationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const { history, savedVideos } = useStorage();

  const accountId = user?.id || 'guest';

  const [feed, setFeed] = useState<RecommendationSections | null>(() => {
    return getCachedFeed(accountId);
  });
  const [feedback, setFeedback] = useState<RecommendationFeedback>(() => {
    return loadFeedback(accountId);
  });
  const [isLoading, setIsLoading] = useState<boolean>(!feed);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [subscriptionsCount, setSubscriptionsCount] = useState<number>(0);

  // Keep a ref to prevent race conditions during async fetches
  const activeAccountIdRef = useRef<string>(accountId);
  activeAccountIdRef.current = accountId;

  // Load / generate recommendations for the active account
  const loadFeed = useCallback(
    async (forceRefresh = false) => {
      const currentAccountId = activeAccountIdRef.current;
      setError(null);

      // Check cache first if not explicitly refreshing
      if (!forceRefresh) {
        const cached = getCachedFeed(currentAccountId);
        // Only accept cached feed if not authenticated OR if the cache has valid subscription data
        if (cached && (!isAuthenticated || (typeof cached.subscriptionsCount === 'number' && cached.subscriptionsCount > 0))) {
          setFeed(cached);
          if (typeof cached.subscriptionsCount === 'number') {
            setSubscriptionsCount(cached.subscriptionsCount);
          }
          setIsLoading(false);
          return;
        }
      }

      if (forceRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      try {
        let subscribedChannelIds: string[] = [];

        // Fetch user's subscribed channels if authenticated
        if (isAuthenticated) {
          try {
            const subsRes = await fetchMySubscriptions(undefined, forceRefresh);
            const subs = subsRes.subscriptions || [];
            subscribedChannelIds = subs.map((s) => s.channelId).filter(Boolean);
            setSubscriptionsCount(subscribedChannelIds.length);

            console.log('[Recommendation Engine Diagnostics]', {
              totalSubscriptionsReceivedByEngine: subscribedChannelIds.length,
            });
          } catch (subsErr) {
            console.warn('[RecommendationContext] Subscriptions fetch error:', subsErr);
          }
        } else {
          setSubscriptionsCount(0);
        }

        const currentFeedback = loadFeedback(currentAccountId);
        const profile = buildUserProfile({
          accountId: currentAccountId,
          history,
          savedVideos,
          subscribedChannelIds,
          feedback: currentFeedback,
        });

        const newFeed = await generateRecommendationFeed({
          profile,
          history,
          savedVideos,
          isAuthenticated,
          forceRefresh,
        });

        // Ensure we only apply if the account hasn't changed during fetch
        if (activeAccountIdRef.current === currentAccountId) {
          setFeed(newFeed);
          setCachedFeed(currentAccountId, newFeed);
        }
      } catch (err: any) {
        console.error('[RecommendationContext] Error generating feed:', err);
        if (activeAccountIdRef.current === currentAccountId) {
          setError('Could not curate your personalized feed.');
        }
      } finally {
        if (activeAccountIdRef.current === currentAccountId) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [history, savedVideos, isAuthenticated]
  );

  // Re-run whenever the active account changes
  useEffect(() => {
    const freshFeedback = loadFeedback(accountId);
    setFeedback(freshFeedback);

    const cached = getCachedFeed(accountId);
    if (cached) {
      setFeed(cached);
      setIsLoading(false);
    } else {
      setFeed(null);
      setIsLoading(true);
    }

    loadFeed(false);
  }, [accountId, loadFeed]);

  const refreshFeed = useCallback(async () => {
    invalidateCachedFeed(accountId);
    await loadFeed(true);
  }, [accountId, loadFeed]);

  const provideFeedback = useCallback(
    async (action: FeedbackAction, video: Video) => {
      // 1. Record feedback in storage
      const updated = recordFeedback(accountId, action, video);
      setFeedback({ ...updated });
      invalidateCachedFeed(accountId);

      // 2. Optimistic UI update: immediately purge hidden/not-interested videos from the active feed
      setFeed((prev) => {
        if (!prev) return null;

        const isTarget = (v: Video) => {
          if (action === 'not_interested' && v.id === video.id) return true;
          if (action === 'hide_channel' && v.channelId === video.channelId) return true;
          return false;
        };

        return {
          forYou: prev.forYou.filter((v) => !isTarget(v)),
          fromSubscriptions: prev.fromSubscriptions.filter((v) => !isTarget(v)),
          discoverNew: prev.discoverNew.filter((v) => !isTarget(v)),
          continueWatching: prev.continueWatching.filter((v) => !isTarget(v)),
          exploreTopics: prev.exploreTopics.map((shelf) => ({
            ...shelf,
            videos: shelf.videos.filter((v) => !isTarget(v)),
          })),
        };
      });
    },
    [accountId]
  );

  const clearPersonalization = useCallback(() => {
    clearFeedback(accountId);
    setFeedback({
      notInterestedVideos: [],
      hiddenChannels: [],
      boostedKeywords: [],
      moreLikeThisVideos: [],
    });
    invalidateCachedFeed(accountId);
    loadFeed(true);
  }, [accountId, loadFeed]);

  const getProvenance = useCallback(
    (videoId: string) => {
      return feed?.provenance?.[videoId];
    },
    [feed]
  );

  return (
    <RecommendationContext.Provider
      value={{
        feed,
        isLoading,
        isRefreshing,
        error,
        feedback,
        subscriptionsCount,
        refreshFeed,
        provideFeedback,
        clearPersonalization,
        getProvenance,
      }}
    >
      {children}
    </RecommendationContext.Provider>
  );
};

export const useRecommendations = (): RecommendationContextType => {
  const context = useContext(RecommendationContext);
  if (!context) {
    return {
      feed: null,
      isLoading: false,
      isRefreshing: false,
      error: null,
      feedback: {
        notInterestedVideos: [],
        hiddenChannels: [],
        boostedKeywords: [],
        moreLikeThisVideos: [],
      },
      subscriptionsCount: 0,
      refreshFeed: async () => {},
      provideFeedback: async () => {},
      clearPersonalization: () => {},
      getProvenance: () => undefined,
    };
  }
  return context;
};
