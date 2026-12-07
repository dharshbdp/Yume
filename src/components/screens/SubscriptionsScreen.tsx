import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Users,
  Search,
  RefreshCw,
  AlertCircle,
  Film,
  Sparkles,
  ChevronRight,
  Filter,
  Check,
} from 'lucide-react';
import { VideoCard } from '../common/VideoCard';
import { EmptyState } from '../common/EmptyState';
import { YouTubeIcon } from '../common/YouTubeIcon';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import {
  fetchMySubscriptions,
  fetchSubscriptionsFeed,
  fetchChannelVideos,
} from '../../api/youtubeAuthenticated';
import { Screen, Video, YouTubeSubscription } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { isVerifiedShort } from '../../engine/contentClassifier';

interface SubscriptionsScreenProps {
  onSelectScreen: (screen: Screen) => void;
  onShowToast: (message: string) => void;
}

export const SubscriptionsScreen: React.FC<SubscriptionsScreenProps> = ({
  onSelectScreen,
  onShowToast,
}) => {
  const { isAuthenticated, user, signIn } = useAuth();
  const { currentVideo, isPlayerOpen } = usePlayer();
  const hasMiniPlayer = Boolean(currentVideo && !isPlayerOpen);

  // View mode: 'feed' (latest uploads) or 'channels' (all subscribed channels list)
  const [viewMode, setViewMode] = useState<'feed' | 'channels'>('feed');

  // Subscriptions data (strictly scoped to active user.id)
  const [subscriptions, setSubscriptions] = useState<YouTubeSubscription[]>([]);
  const [isLoadingSubs, setIsLoadingSubs] = useState<boolean>(false);
  const [subsError, setSubsError] = useState<string | null>(null);

  // Channel filter / search query
  const [channelSearchQuery, setChannelSearchQuery] = useState<string>('');

  // Selected channel for feed filtering (null = all channels feed)
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);

  // Latest uploads feed data
  const [feedVideos, setFeedVideos] = useState<Video[]>([]);
  const [channelVideos, setChannelVideos] = useState<Video[]>([]);
  const [isLoadingFeed, setIsLoadingFeed] = useState<boolean>(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Account-aware Cache Keys
  const cacheKeySubs = user ? `yume_subs_${user.id}` : null;
  const cacheKeyFeed = user ? `yume_subs_feed_${user.id}` : null;

  // Load subscriptions and feed for active user
  const loadDataForUser = useCallback(async (bypassCache = false) => {
    if (!isAuthenticated || !user) {
      setSubscriptions([]);
      setFeedVideos([]);
      setChannelVideos([]);
      return;
    }

    setIsLoadingSubs(true);
    setIsLoadingFeed(true);
    setSubsError(null);
    setFeedError(null);

    // 1. Try reading from account-specific cache if not bypassing
    if (!bypassCache && cacheKeySubs && cacheKeyFeed) {
      try {
        const cachedSubs = sessionStorage.getItem(cacheKeySubs);
        const cachedFeed = sessionStorage.getItem(cacheKeyFeed);
        if (cachedSubs) {
          setSubscriptions(JSON.parse(cachedSubs));
          setIsLoadingSubs(false);
        }
        if (cachedFeed) {
          setFeedVideos(JSON.parse(cachedFeed));
          setIsLoadingFeed(false);
        }
      } catch (err) {
        console.warn('[SubscriptionsScreen] Cache read error:', err);
      }
    }

    // 2. Fetch fresh subscriptions from API
    try {
      const subsRes = await fetchMySubscriptions(undefined, bypassCache);
      setSubscriptions(subsRes.subscriptions);
      if (cacheKeySubs) {
        sessionStorage.setItem(cacheKeySubs, JSON.stringify(subsRes.subscriptions));
      }
    } catch (err: any) {
      console.error('[SubscriptionsScreen] Failed fetching subscriptions:', err);
      setSubsError(err?.message || 'Could not load subscribed channels.');
    } finally {
      setIsLoadingSubs(false);
    }

    // 3. Fetch latest uploads feed
    try {
      const feedRes = await fetchSubscriptionsFeed(bypassCache);
      setFeedVideos(feedRes.videos);
      if (cacheKeyFeed) {
        sessionStorage.setItem(cacheKeyFeed, JSON.stringify(feedRes.videos));
      }
    } catch (err: any) {
      console.error('[SubscriptionsScreen] Failed fetching feed:', err);
      setFeedError(err?.message || 'Could not load subscriptions feed.');
    } finally {
      setIsLoadingFeed(false);
    }
  }, [isAuthenticated, user, cacheKeySubs, cacheKeyFeed]);

  // Account awareness: trigger reload when active user.id changes
  useEffect(() => {
    setSelectedChannelId(null);
    setChannelVideos([]);
    setChannelSearchQuery('');
    loadDataForUser(false);
  }, [user?.id, loadDataForUser]);

  // Handle single channel selection
  const handleSelectChannel = async (channelId: string | null) => {
    triggerHaptic('light');
    if (channelId === selectedChannelId) {
      // Toggle off to "all channels"
      setSelectedChannelId(null);
      setChannelVideos([]);
      return;
    }

    setSelectedChannelId(channelId);
    if (!channelId) {
      setChannelVideos([]);
      return;
    }

    // Fetch uploads for selected channel
    setIsLoadingFeed(true);
    setFeedError(null);
    try {
      const res = await fetchChannelVideos(channelId);
      setChannelVideos(res.videos);
    } catch (err: any) {
      setFeedError(err?.message || 'Failed to load uploads for this channel.');
    } finally {
      setIsLoadingFeed(false);
    }
  };

  const handleManualRefresh = async () => {
    triggerHaptic('medium');
    setIsRefreshing(true);
    await loadDataForUser(true);
    setIsRefreshing(false);
    onShowToast('Subscriptions feed updated');
  };

  // Filter subscriptions by search query
  const filteredSubscriptions = useMemo(() => {
    if (!channelSearchQuery.trim()) return subscriptions;
    const q = channelSearchQuery.toLowerCase().trim();
    return subscriptions.filter(
      (sub) =>
        sub.title.toLowerCase().includes(q) ||
        (sub.description && sub.description.toLowerCase().includes(q))
    );
  }, [subscriptions, channelSearchQuery]);

  // Active videos to display: channel-specific uploads if selected, otherwise aggregated feed
  const rawVideos = selectedChannelId ? channelVideos : feedVideos;
  const activeChannel = subscriptions.find((s) => s.channelId === selectedChannelId);

  // Strictly sort all subscription uploads reverse-chronologically
  const sortedRawVideos = useMemo(() => {
    return [...rawVideos].sort((a, b) => {
      const timeA = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const timeB = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      return timeB - timeA;
    });
  }, [rawVideos]);

  // Content type filter: 'videos' (regular long-form) vs 'shorts' (vertical Shorts)
  const [contentFilter, setContentFilter] = useState<'videos' | 'shorts'>('videos');

  const regularVideos = useMemo(() => {
    return sortedRawVideos.filter((v) => !isVerifiedShort(v));
  }, [sortedRawVideos]);

  const shortsVideos = useMemo(() => {
    return sortedRawVideos.filter((v) => isVerifiedShort(v));
  }, [sortedRawVideos]);

  const activeVideos = contentFilter === 'videos' ? regularVideos : shortsVideos;

  return (
    <div className={`min-h-screen relative w-full pt-4 ${hasMiniPlayer ? 'pb-safe-nav-player lg:pb-24' : 'pb-safe-nav lg:pb-14'}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* SIGNED OUT STATE */}
        {!isAuthenticated || !user ? (
          <div className="bg-[#222222] border border-[#333333] rounded-2xl p-6 sm:p-10 text-center max-w-md mx-auto my-12 space-y-5 shadow-sm animate-fade-in">
            <div className="w-16 h-16 rounded-full bg-[#292929] border border-[#3a3a3a] flex items-center justify-center mx-auto text-[#FF5F1F]">
              <Users className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-[#F2F2F2]">
                Your Subscriptions Feed
              </h2>
              <p className="text-xs text-[#A0A0A0] leading-relaxed max-w-sm mx-auto">
                Sign in with your Google account to follow the channels you love and stream their latest video uploads.
              </p>
            </div>

            <div className="bg-[#1e1e1e] border border-[#2e2e2e] rounded-xl p-4 text-left space-y-2 text-xs text-[#A0A0A0]">
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                <span>Aggregated latest uploads chronological feed</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                <span>Filter uploads by individual subscribed creators</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[#FF5F1F]" />
                <span>Zero client-token storage • Multi-account support</span>
              </div>
            </div>

            <button
              onClick={() => signIn('consent')}
              className="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl text-xs font-semibold bg-[#F2F2F2] text-[#191919] hover:bg-white transition-all shadow-md active:scale-95"
            >
              <YouTubeIcon className="w-4 h-4 text-[#FF5F1F]" />
              <span>Sign in with Google</span>
            </button>
          </div>
        ) : (
          /* SIGNED IN STATE */
          <div className="space-y-6 animate-fade-in">
            
            {/* Screen Header & Top Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#292929] gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#F2F2F2]">
                    Subscriptions
                  </h1>
                  <span className="text-[11px] font-medium text-[#FF5F1F] bg-[#FF5F1F]/10 px-2 py-0.5 rounded-full border border-[#FF5F1F]/20">
                    {subscriptions.length} channels
                  </span>
                </div>
                <p className="text-xs text-[#A0A0A0] mt-0.5">
                  Synced with <span className="text-[#F2F2F2] font-mono">{user.email}</span>
                </p>
              </div>

              {/* View Toggle & Refresh Action (Liquid Glass Capsules) */}
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <div className="relative yume-glass yume-glass--control p-1 rounded-full">
                  <div className="relative z-10 grid grid-cols-2 items-center text-xs w-[228px]">
                    <span
                      aria-hidden="true"
                      className="yume-glass-indicator pointer-events-none absolute top-0 bottom-0 left-0 w-1/2 rounded-full"
                      style={{
                        transform: `translate3d(${viewMode === 'channels' ? 100 : 0}%, 0, 0)`,
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setViewMode('feed');
                      }}
                      className={`relative z-10 min-h-[44px] px-3 rounded-full font-medium flex items-center justify-center yume-glass-press yume-glass-focus ${
                        viewMode === 'feed'
                          ? 'text-[#FF5F1F] font-semibold'
                          : 'text-[#D8D8D8] hover:text-[#F2F2F2]'
                      }`}
                    >
                      Latest Uploads
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setViewMode('channels');
                      }}
                      className={`relative z-10 min-h-[44px] px-3 rounded-full font-medium flex items-center justify-center yume-glass-press yume-glass-focus ${
                        viewMode === 'channels'
                          ? 'text-[#FF5F1F] font-semibold'
                          : 'text-[#D8D8D8] hover:text-[#F2F2F2]'
                      }`}
                    >
                      Channels
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleManualRefresh}
                  disabled={isRefreshing || isLoadingFeed}
                  className="relative min-w-[44px] min-h-[44px] rounded-full yume-glass yume-glass--control text-[#E5E5E5] hover:text-[#FF5F1F] flex items-center justify-center yume-glass-press yume-glass-focus disabled:opacity-50"
                  title="Refresh feed"
                  aria-label="Refresh subscriptions feed"
                >
                  <RefreshCw className={`w-4 h-4 relative z-10 ${isRefreshing ? 'animate-spin text-[#FF5F1F]' : ''}`} />
                </button>
              </div>
            </div>

            {/* Subscribed Channels Avatar Strip (Visible in both views) */}
            <div className="space-y-2">
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar py-1 -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
                {/* All Channels Button */}
                <button
                  onClick={() => handleSelectChannel(null)}
                  className={`flex flex-col items-center shrink-0 w-16 group text-center focus:outline-none transition-all`}
                >
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center p-0.5 border-2 transition-all ${
                      selectedChannelId === null && viewMode === 'feed'
                        ? 'border-[#FF5F1F] bg-[#FF5F1F]/20 text-[#FF5F1F] scale-105'
                        : 'border-[#333333] bg-[#222222] text-[#A0A0A0] group-hover:border-[#666666]'
                    }`}
                  >
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <span
                    className={`text-[10px] mt-1 line-clamp-1 w-full transition-colors ${
                      selectedChannelId === null && viewMode === 'feed'
                        ? 'text-[#FF5F1F] font-semibold'
                        : 'text-[#A0A0A0] group-hover:text-[#F2F2F2]'
                    }`}
                  >
                    All
                  </span>
                </button>

                {/* Individual Channel Avatars */}
                {subscriptions.map((sub) => {
                  const isSelected = selectedChannelId === sub.channelId;
                  return (
                    <button
                      key={sub.id}
                      onClick={() => {
                        setViewMode('feed');
                        handleSelectChannel(sub.channelId);
                      }}
                      className="flex flex-col items-center shrink-0 w-16 group text-center focus:outline-none transition-all"
                      title={sub.title}
                    >
                      <div
                        className={`w-12 h-12 rounded-full overflow-hidden p-0.5 border-2 transition-all ${
                          isSelected
                            ? 'border-[#FF5F1F] scale-105 shadow-md shadow-[#FF5F1F]/10'
                            : 'border-[#333333] group-hover:border-[#666666]'
                        }`}
                      >
                        {sub.thumbnailUrl ? (
                          <img
                            src={sub.thumbnailUrl}
                            alt={sub.title}
                            className="w-full h-full object-cover rounded-full"
                          />
                        ) : (
                          <div className="w-full h-full bg-[#222222] flex items-center justify-center text-[#A0A0A0]">
                            <Users className="w-5 h-5" />
                          </div>
                        )}
                      </div>
                      <span
                        className={`text-[10px] mt-1 line-clamp-1 w-full transition-colors ${
                          isSelected ? 'text-[#FF5F1F] font-semibold' : 'text-[#A0A0A0] group-hover:text-[#F2F2F2]'
                        }`}
                      >
                        {sub.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* VIEW 1: LATEST UPLOADS FEED */}
            {viewMode === 'feed' && (
              <div className="space-y-4">
                {/* Content Type Filter: Latest Videos vs Shorts */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => {
                      triggerHaptic('selection');
                      setContentFilter('videos');
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      contentFilter === 'videos'
                        ? 'bg-[#FF5F1F] text-white shadow-sm'
                        : 'bg-[#222222] border border-[#333333] text-[#A0A0A0] hover:text-[#F2F2F2]'
                    }`}
                  >
                    Latest Videos ({regularVideos.length})
                  </button>

                  <button
                    onClick={() => {
                      triggerHaptic('selection');
                      setContentFilter('shorts');
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      contentFilter === 'shorts'
                        ? 'bg-[#FF5F1F] text-white shadow-sm'
                        : 'bg-[#222222] border border-[#333333] text-[#A0A0A0] hover:text-[#F2F2F2]'
                    }`}
                  >
                    Shorts ({shortsVideos.length})
                  </button>
                </div>

                {/* Active Filter Indicator */}
                {selectedChannelId && activeChannel && (
                  <div className="flex items-center justify-between p-3 rounded-xl bg-[#222222] border border-[#333333]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={activeChannel.thumbnailUrl}
                        alt={activeChannel.title}
                        className="w-6 h-6 rounded-full object-cover border border-[#444444]"
                      />
                      <span className="text-xs font-semibold text-[#F2F2F2] truncate">
                        Filtering by: {activeChannel.title} ({contentFilter === 'videos' ? 'Latest Videos' : 'Shorts'})
                      </span>
                    </div>
                    <button
                      onClick={() => handleSelectChannel(null)}
                      className="text-xs text-[#FF5F1F] hover:underline font-medium"
                    >
                      Clear Filter
                    </button>
                  </div>
                )}

                {/* Feed Content */}
                {isLoadingFeed ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                    {[...Array(8)].map((_, i) => (
                      <div key={i} className="animate-pulse space-y-3">
                        <div className="aspect-video bg-[#222222] rounded-xl" />
                        <div className="h-3.5 bg-[#292929] rounded w-5/6" />
                        <div className="h-3 bg-[#292929] rounded w-1/2" />
                      </div>
                    ))}
                  </div>
                ) : feedError ? (
                  <div className="py-12 text-center space-y-3 text-rose-400">
                    <AlertCircle className="w-8 h-8 mx-auto" />
                    <p className="text-xs">{feedError}</p>
                    <button
                      onClick={() => loadDataForUser(true)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#222222] border border-[#333333] text-[#F2F2F2] hover:border-[#FF5F1F]"
                    >
                      Retry
                    </button>
                  </div>
                ) : activeVideos.length === 0 ? (
                  <EmptyState
                    icon={Film}
                    title={contentFilter === 'videos' ? 'No Recent Videos' : 'No Recent Shorts'}
                    description={
                      selectedChannelId
                        ? `No ${contentFilter === 'videos' ? 'long-form videos' : 'Shorts'} found for this channel.`
                        : `No ${contentFilter === 'videos' ? 'long-form videos' : 'Shorts'} found in your subscriptions feed.`
                    }
                    actionLabel="Discover Content"
                    onAction={() => onSelectScreen('home')}
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                    {activeVideos.map((video) => (
                      <VideoCard
                        key={video.id}
                        video={video}
                        variant="large"
                        onShowToast={onShowToast}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* VIEW 2: CHANNELS DIRECTORY */}
            {viewMode === 'channels' && (
              <div className="space-y-4">
                {/* Search & Filter Bar */}
                <div className="relative max-w-md">
                  <Search className="w-4 h-4 text-[#A0A0A0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={channelSearchQuery}
                    onChange={(e) => setChannelSearchQuery(e.target.value)}
                    placeholder="Filter subscribed channels..."
                    className="w-full bg-[#222222] border border-[#333333] rounded-xl pl-10 pr-4 py-2 text-xs text-[#F2F2F2] placeholder-[#A0A0A0]/60 focus:outline-none focus:border-[#FF5F1F] transition-colors"
                  />
                  {channelSearchQuery && (
                    <button
                      onClick={() => setChannelSearchQuery('')}
                      className="text-xs text-[#A0A0A0] hover:text-[#F2F2F2] absolute right-3 top-1/2 -translate-y-1/2 p-1"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {isLoadingSubs ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {[...Array(6)].map((_, i) => (
                      <div key={i} className="animate-pulse bg-[#222222] p-4 rounded-xl flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-[#292929]" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3 bg-[#292929] rounded w-3/4" />
                          <div className="h-2 bg-[#292929] rounded w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : filteredSubscriptions.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#A0A0A0]">
                    {channelSearchQuery
                      ? `No subscribed channels matching "${channelSearchQuery}"`
                      : 'No subscribed channels found.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredSubscriptions.map((sub) => (
                      <div
                        key={sub.id}
                        onClick={() => {
                          setViewMode('feed');
                          handleSelectChannel(sub.channelId);
                        }}
                        className="bg-[#222222] border border-[#2e2e2e] hover:border-[#FF5F1F]/50 rounded-xl p-3.5 flex items-center justify-between group cursor-pointer transition-all shadow-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-11 h-11 rounded-full overflow-hidden bg-[#191919] border border-[#333333] shrink-0">
                            {sub.thumbnailUrl ? (
                              <img
                                src={sub.thumbnailUrl}
                                alt={sub.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#A0A0A0]">
                                <Users className="w-5 h-5" />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs font-semibold text-[#F2F2F2] truncate group-hover:text-[#FF5F1F] transition-colors">
                              {sub.title}
                            </h4>
                            <p className="text-[11px] text-[#A0A0A0] line-clamp-1 mt-0.5">
                              {sub.description || 'YouTube Channel'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 text-[11px] text-[#A0A0A0] group-hover:text-[#FF5F1F] shrink-0 ml-2">
                          <span className="hidden xs:inline">Feed</span>
                          <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          </div>
        )}

      </div>
    </div>
  );
};

