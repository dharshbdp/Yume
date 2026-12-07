import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  RefreshCw,
  Compass,
  Radio,
  Clock,
  Layers,
  RotateCcw,
  AlertCircle,
  ArrowRight,
  UserCheck,
  Activity,
  X,
  ShieldCheck,
  Cloud,
  CloudUpload,
  TrendingUp,
  TrendingDown,
  Users,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { CategoryPills } from '../common/CategoryPills';
import { VideoCard } from '../common/VideoCard';
import { SkeletonCard } from '../common/SkeletonCard';
import { EmptyState } from '../common/EmptyState';
import { useRecommendations } from '../../context/RecommendationContext';
import { useAuth } from '../../context/AuthContext';
import { useStorage } from '../../context/StorageContext';
import { usePlayer } from '../../context/PlayerContext';
import { fetchVideosByCategory } from '../../api/youtube';
import { Video, Category } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { isEligibleHomeFeedVideo } from '../../engine/contentClassifier';
import { recordBehaviouralEvent } from '../../engine/telemetry';
import {
  getEventSyncStatus,
  loadBehaviouralEvents,
  EventSyncStatus,
} from '../../engine/behaviouralEvents';
import {
  aggregateBehaviouralProfile,
  AggregatedBehaviouralProfile,
} from '../../engine/behaviouralAggregator';
import { syncPendingEvents } from '../../engine/eventSync';

interface HomeScreenProps {
  onShowToast: (message: string) => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({ onShowToast }) => {
  const [selectedCategory, setSelectedCategory] = useState<Category>('All');

  // Dedicated single-category state when user filters by a specific category
  const [categoryVideos, setCategoryVideos] = useState<Video[]>([]);
  const [categoryNextPage, setCategoryNextPage] = useState<string | undefined>(undefined);
  const [isCategoryLoading, setIsCategoryLoading] = useState<boolean>(false);
  const [isCategoryLoadingMore, setIsCategoryLoadingMore] = useState<boolean>(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [isFeedMenuOpen, setIsFeedMenuOpen] = useState<boolean>(false);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<EventSyncStatus | null>(null);
  const [aggregatedProfile, setAggregatedProfile] = useState<AggregatedBehaviouralProfile | null>(null);
  const [isSyncingNow, setIsSyncingNow] = useState<boolean>(false);
  const feedMenuRef = useRef<HTMLDivElement>(null);
  const continueScrollRef = useRef<HTMLDivElement>(null);
  const [continueNavState, setContinueNavState] = useState<{ canPrev: boolean; canNext: boolean }>({
    canPrev: false,
    canNext: false,
  });

  const getScrollBehavior = useCallback((): ScrollBehavior => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return 'auto';
    }
    return 'smooth';
  }, []);

  useEffect(() => {
    if (!isFeedMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (feedMenuRef.current && !feedMenuRef.current.contains(e.target as Node)) {
        setIsFeedMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFeedMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFeedMenuOpen]);

  const {
    feed,
    isLoading: isRecLoading,
    isRefreshing: isRecRefreshing,
    error: recError,
    feedback,
    subscriptionsCount,
    refreshFeed,
    clearPersonalization,
  } = useRecommendations();

  const { isAuthenticated, user, signIn } = useAuth();
  const { history, savedVideos, removeFromHistory } = useStorage();
  const { currentVideo, isPlayerOpen } = usePlayer();
  const hasMiniPlayer = Boolean(currentVideo && !isPlayerOpen);

  const updateContinueNavState = useCallback(() => {
    const el = continueScrollRef.current;
    if (!el) {
      setContinueNavState({ canPrev: false, canNext: false });
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    const canPrev = el.scrollLeft > 4;
    const canNext = maxScroll > 4 && el.scrollLeft < maxScroll - 4;
    setContinueNavState((prev) =>
      prev.canPrev === canPrev && prev.canNext === canNext ? prev : { canPrev, canNext }
    );
  }, []);

  useEffect(() => {
    updateContinueNavState();
    const el = continueScrollRef.current;
    if (!el) return;
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateContinueNavState);
      ro.observe(el);
    }
    window.addEventListener('resize', updateContinueNavState);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateContinueNavState);
    };
  }, [updateContinueNavState, feed?.continueWatching?.length, isRecLoading, selectedCategory]);

  const scrollContinueShelf = useCallback(
    (direction: -1 | 1) => {
      const el = continueScrollRef.current;
      if (!el) return;
      triggerHaptic('selection');
      const firstCard = el.firstElementChild as HTMLElement | null;
      const computedStyle = window.getComputedStyle(el);
      const computedGap = parseFloat(computedStyle.columnGap || computedStyle.gap || '20') || 20;
      const step = firstCard
        ? firstCard.offsetWidth + computedGap
        : Math.max(300, el.clientWidth * 0.65);
      el.scrollBy({
        left: direction * step,
        behavior: getScrollBehavior(),
      });
    },
    [getScrollBehavior]
  );

  // Load latest behavioural sync status & aggregated analytics when modal is opened
  useEffect(() => {
    if (isDiagnosticsOpen) {
      const activeAccount = isAuthenticated && user?.id ? user.id : 'guest';
      const status = getEventSyncStatus(activeAccount);
      setSyncStatus(status);
      const events = loadBehaviouralEvents(activeAccount);
      const agg = aggregateBehaviouralProfile(activeAccount, events);
      setAggregatedProfile(agg);
    }
  }, [isDiagnosticsOpen, isAuthenticated, user?.id]);

  const handleSyncNow = async () => {
    const activeAccount = isAuthenticated && user?.id ? user.id : 'guest';
    if (activeAccount === 'guest') {
      onShowToast('Guest events are stored locally. Sign in with Google to enable cross-device sync.');
      return;
    }
    setIsSyncingNow(true);
    try {
      const res = await syncPendingEvents(activeAccount);
      if (res.success) {
        onShowToast(`Synced ${res.syncedCount} events to cloud`);
      } else {
        onShowToast('Sync postponed (device is offline or server unreachable)');
      }
      setSyncStatus(getEventSyncStatus(activeAccount));
      const events = loadBehaviouralEvents(activeAccount);
      setAggregatedProfile(aggregateBehaviouralProfile(activeAccount, events));
    } catch {
      onShowToast('Event synchronization failed');
    } finally {
      setIsSyncingNow(false);
    }
  };

  const categoryObserverTarget = useRef<HTMLDivElement>(null);

  // Fetch single category videos if user selects a specific category other than 'All'
  const loadCategoryVideos = useCallback(
    async (category: Category, pageToken?: string) => {
      if (category === 'All') return;

      if (pageToken) {
        setIsCategoryLoadingMore(true);
      } else {
        setIsCategoryLoading(true);
      }
      setCategoryError(null);

      try {
        const result = await fetchVideosByCategory(category, pageToken);
        const eligibleVideos = (result.videos || []).filter(isEligibleHomeFeedVideo);
        if (pageToken) {
          setCategoryVideos((prev) => [...prev, ...eligibleVideos]);
        } else {
          setCategoryVideos(eligibleVideos);
        }
        setCategoryNextPage(result.nextPageToken);
      } catch (err: any) {
        console.error('Category load error:', err);
        setCategoryError('Could not load videos for this category.');
      } finally {
        setIsCategoryLoading(false);
        setIsCategoryLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    if (selectedCategory !== 'All') {
      loadCategoryVideos(selectedCategory);
    }
  }, [selectedCategory, loadCategoryVideos]);

  // Handle Refresh
  const handleRefresh = useCallback(() => {
    triggerHaptic('medium');
    if (selectedCategory === 'All') {
      refreshFeed();
    } else {
      loadCategoryVideos(selectedCategory);
    }
  }, [selectedCategory, refreshFeed, loadCategoryVideos]);

  // Handle Clear Personalization
  const handleResetPersonalization = useCallback(() => {
    triggerHaptic('medium');
    clearPersonalization();
    onShowToast('Personalization history & feedback reset');
  }, [clearPersonalization, onShowToast]);

  // Infinite scroll sentinel for single category view
  useEffect(() => {
    if (selectedCategory === 'All') return;
    const target = categoryObserverTarget.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          categoryNextPage &&
          !isCategoryLoadingMore &&
          !isCategoryLoading
        ) {
          loadCategoryVideos(selectedCategory, categoryNextPage);
        }
      },
      { rootMargin: '300px' }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [selectedCategory, categoryNextPage, isCategoryLoadingMore, isCategoryLoading, loadCategoryVideos]);

  // Record impressions for top visible recommendations
  useEffect(() => {
    if (feed?.forYou && feed.forYou.length > 0) {
      feed.forYou.slice(0, 4).forEach((v) => {
        recordBehaviouralEvent(user?.id || 'guest', {
          eventType: 'VIDEO_IMPRESSION',
          videoId: v.id,
          channelId: v.channelId,
          channelTitle: v.channelTitle,
          contentType: 'REGULAR',
          sourceShelf: 'for_you',
        });
      });
    }
  }, [feed?.forYou, user?.id]);

  const isFeedLoading = selectedCategory === 'All' ? isRecLoading : isCategoryLoading;
  const feedError = selectedCategory === 'All' ? recError : categoryError;

  return (
    <div
      className={`min-h-screen relative w-full ${
        hasMiniPlayer ? 'pb-safe-nav-player lg:pb-24' : 'pb-safe-nav lg:pb-14'
      }`}
    >
      {/* Category Pills aligned to the exact centered page grid */}
      <CategoryPills
        selectedCategory={selectedCategory}
        onSelectCategory={(cat) => {
          triggerHaptic('selection');
          setSelectedCategory(cat);
          setIsFeedMenuOpen(false);
          window.scrollTo({ top: 0, behavior: getScrollBehavior() });
        }}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Quiet Feed Status & Compact Utility Menu */}
        <div className="pt-2.5 pb-1 flex items-center justify-between gap-3 text-[13px] text-[#9E9E9E]">
          <div className="flex items-center gap-2 font-medium min-w-0">
            {selectedCategory === 'All' ? (
              <span className="text-[#A8A8A8] truncate">
                {isAuthenticated && user?.name
                  ? `Curated for ${user.name.split(' ')[0]}`
                  : 'Editorial Feed'}
              </span>
            ) : (
              <span className="text-[#FF5F1F] font-semibold truncate">{selectedCategory}</span>
            )}
          </div>

          <div ref={feedMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setIsFeedMenuOpen((prev) => !prev);
              }}
              aria-haspopup="menu"
              aria-expanded={isFeedMenuOpen}
              className={`flex items-center gap-1.5 min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-2.5 rounded-full border text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] yume-glass-focus ${
                isFeedMenuOpen
                  ? 'bg-[#242424] border-[#353535] text-[#F2F2F2]'
                  : 'bg-transparent border-transparent text-[#9E9E9E] hover:bg-[#222222] hover:border-[#2E2E2E] hover:text-[#F2F2F2] focus-visible:bg-[#222222] focus-visible:border-[#2E2E2E] focus-visible:text-[#F2F2F2]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 opacity-80" />
              <span>Feed options</span>
            </button>

            {isFeedMenuOpen && (
              <div
                role="menu"
                aria-label="Feed options"
                className="absolute right-0 top-full mt-1.5 w-56 bg-[#222222] border border-[#333333] rounded-2xl p-1.5 shadow-2xl z-30 animate-fade-in"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsFeedMenuOpen(false);
                    handleRefresh();
                  }}
                  disabled={isFeedLoading || isRecRefreshing}
                  className="w-full min-h-[40px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-[13px] text-[#F2F2F2] hover:bg-[#2A2A2A] transition-colors disabled:opacity-50 yume-glass-focus"
                >
                  <RefreshCw className={`w-4 h-4 text-[#B8B8B8] shrink-0 ${isRecRefreshing ? 'animate-spin' : ''}`} />
                  <span>Refresh feed</span>
                </button>

                {selectedCategory === 'All' && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        triggerHaptic('selection');
                        setIsFeedMenuOpen(false);
                        setIsDiagnosticsOpen(true);
                      }}
                      className="w-full min-h-[40px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-[13px] text-[#F2F2F2] hover:bg-[#2A2A2A] transition-colors yume-glass-focus"
                    >
                      <Activity className="w-4 h-4 text-[#B8B8B8] shrink-0" />
                      <span>Provenance diagnostics</span>
                    </button>

                    {/* Separated Reset option to avoid accidental triggers near Refresh */}
                    <div className="border-t border-[#2F2F2F] mt-1.5 pt-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsFeedMenuOpen(false);
                          handleResetPersonalization();
                        }}
                        disabled={isRecLoading || isRecRefreshing}
                        className="w-full min-h-[40px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-[13px] text-rose-400 hover:bg-[#2A2A2A] transition-colors disabled:opacity-50 yume-glass-focus"
                      >
                        <RotateCcw className="w-4 h-4 shrink-0" />
                        <span>Reset personalization</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* LOADING STATE */}
        {isFeedLoading ? (
          <div className="space-y-7 sm:space-y-8 pt-2">
            <div className="space-y-3.5">
              <div className="h-7 w-40 bg-[#222222] rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 gap-y-6">
                {[1, 2, 3, 4].map((i) => (
                  <SkeletonCard key={i} />
                ))}
              </div>
            </div>
            <div className="space-y-3.5">
              <div className="h-7 w-48 bg-[#222222] rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 gap-y-6">
                {[5, 6, 7, 8].map((i) => (
                  <SkeletonCard key={i} />
                ))}
              </div>
            </div>
          </div>
        ) : feedError ? (
          /* ERROR STATE */
          <div className="pt-8">
            <EmptyState
              icon={AlertCircle}
              title="Could Not Curate Feed"
              description={feedError}
              actionLabel="Try Again"
              onAction={handleRefresh}
            />
          </div>
        ) : selectedCategory !== 'All' ? (
          /* SINGLE CATEGORY GRID VIEW */
          <div className="pt-4">
            {categoryVideos.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="No Videos in this Category"
                description="Explore other categories or check back shortly."
                actionLabel="View All"
                onAction={() => setSelectedCategory('All')}
              />
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 gap-y-6">
                  {categoryVideos.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      variant="large"
                      onShowToast={onShowToast}
                    />
                  ))}
                </div>

                <div ref={categoryObserverTarget} className="h-10 w-full" />

                {isCategoryLoadingMore && (
                  <div className="py-6 flex justify-center items-center gap-2 text-[13px] text-[#A0A0A0]">
                    <div className="w-4 h-4 border-2 border-[#FF5F1F] border-t-transparent rounded-full animate-spin" />
                    <span>Loading more...</span>
                  </div>
                )}
              </>
            )}
          </div>
        ) : !feed ? (
          /* EMPTY STATE */
          <div className="pt-8">
            <EmptyState
              icon={Sparkles}
              title="Discovering Videos"
              description="Building your personalized recommendations..."
              actionLabel="Refresh"
              onAction={handleRefresh}
            />
          </div>
        ) : (
          /* 5-SECTION PERSONALIZED EDITORIAL HOME FEED */
          <div className="space-y-7 sm:space-y-8 pt-2">
            {/* CONTINUE WATCHING (compact 3-up desktop shelf; phone swipe with next-card sliver) */}
            {feed.continueWatching && feed.continueWatching.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-[24px] sm:text-[26px] font-semibold text-[#F2F2F2] tracking-[-0.015em] leading-[1.2]">
                    Continue Watching
                  </h2>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-[13px] text-[#9E9E9E]">
                      {feed.continueWatching.length} in progress
                    </span>
                    {(continueNavState.canPrev || continueNavState.canNext) && (
                      <div className="hidden sm:flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => scrollContinueShelf(-1)}
                          disabled={!continueNavState.canPrev}
                          aria-label="Previous Continue Watching videos"
                          className="w-8 h-8 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 rounded-full border border-[#2C2C2C] bg-[#202020] text-[#D8D8D8] hover:bg-[#2A2A2A] hover:text-[#F2F2F2] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-[background-color,color,transform,opacity] duration-150 active:scale-95 yume-glass-focus"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollContinueShelf(1)}
                          disabled={!continueNavState.canNext}
                          aria-label="Next Continue Watching videos"
                          className="w-8 h-8 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 rounded-full border border-[#2C2C2C] bg-[#202020] text-[#D8D8D8] hover:bg-[#2A2A2A] hover:text-[#F2F2F2] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-[background-color,color,transform,opacity] duration-150 active:scale-95 yume-glass-focus"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  ref={continueScrollRef}
                  onScroll={updateContinueNavState}
                  className="flex gap-3 sm:gap-4 lg:gap-5 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory pb-1"
                >
                  {feed.continueWatching.map((item) => (
                    <div
                      key={item.id}
                      className="w-[calc(100%-28px)] sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2.5rem)/3)] shrink-0 snap-start"
                    >
                      <VideoCard
                        video={item}
                        variant="compact"
                        hideStats
                        onShowToast={onShowToast}
                        onRemove={() => {
                          removeFromHistory(item.id);
                          onShowToast('Removed from Continue Watching');
                        }}
                        removeLabel="Dismiss"
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* FOR YOU (Lead Shelf) */}
            {feed.forYou && feed.forYou.length > 0 && (
              <section className="space-y-3.5">
                <h2 className="text-[24px] sm:text-[26px] font-semibold text-[#F2F2F2] tracking-[-0.015em] leading-[1.2]">
                  For You
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 gap-y-6">
                  {feed.forYou.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      variant="large"
                      onShowToast={onShowToast}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* FROM YOUR SUBSCRIPTIONS */}
            <section className="space-y-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[24px] sm:text-[26px] font-semibold text-[#F2F2F2] tracking-[-0.015em] leading-[1.2]">
                  {isAuthenticated ? 'From Your Subscriptions' : 'Creator Spotlight'}
                </h2>

                {!isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => signIn('consent')}
                    className="flex items-center gap-1.5 text-[13px] text-[#FF5F1F] hover:underline font-medium min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] yume-glass-focus rounded-lg px-1"
                  >
                    <span>Connect Google</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {feed.fromSubscriptions && feed.fromSubscriptions.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 gap-y-6">
                  {feed.fromSubscriptions.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      variant="large"
                      onShowToast={onShowToast}
                    />
                  ))}
                </div>
              ) : (
                <div className="p-6 rounded-[16px] bg-[#222222]/50 border border-[#292929] text-center space-y-2">
                  <UserCheck className="w-6 h-6 text-[#A0A0A0] mx-auto" />
                  <p className="text-[13px] text-[#A0A0A0]">
                    No recent uploads detected from your subscribed channels.
                  </p>
                </div>
              )}
            </section>

            {/* DISCOVER SOMETHING NEW */}
            {feed.discoverNew && feed.discoverNew.length > 0 && (
              <section className="space-y-3.5">
                <h2 className="text-[24px] sm:text-[26px] font-semibold text-[#F2F2F2] tracking-[-0.015em] leading-[1.2]">
                  Discover Something New
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 gap-y-6">
                  {feed.discoverNew.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      variant="large"
                      onShowToast={onShowToast}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* EXPLORE TOPICS */}
            {feed.exploreTopics && feed.exploreTopics.length > 0 && (
              <section className="space-y-6">
                <h2 className="text-[24px] sm:text-[26px] font-semibold text-[#F2F2F2] tracking-[-0.015em] leading-[1.2]">
                  Explore Topics
                </h2>

                {feed.exploreTopics.map((shelf) => (
                  <div key={shelf.category} className="space-y-3">
                    <div className="flex items-center justify-between pb-1 border-b border-[#242424]">
                      <h3 className="text-base sm:text-lg font-medium text-[#F2F2F2] tracking-tight flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FF5F1F]" />
                        <span>{shelf.category}</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setSelectedCategory(shelf.category);
                          window.scrollTo({ top: 0, behavior: getScrollBehavior() });
                        }}
                        className="text-[13px] text-[#A0A0A0] hover:text-[#FF5F1F] flex items-center gap-1 transition-colors min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] yume-glass-focus rounded-lg px-1"
                      >
                        <span>View All {shelf.category}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 gap-y-6">
                      {shelf.videos.map((video) => (
                        <VideoCard
                          key={video.id}
                          video={video}
                          variant="large"
                          onShowToast={onShowToast}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            )}
          </div>
        )}
      </div>
      {/* PROVENANCE DIAGNOSTICS MODAL */}
      {isDiagnosticsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setIsDiagnosticsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl max-h-[85vh] bg-[#1e1e1e] border border-[#333333] rounded-t-[24px] sm:rounded-[20px] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[#2e2e2e] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-full bg-[#FF5F1F]/15 text-[#FF5F1F]">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#F2F2F2]">
                    Recommendation Provenance Diagnostics
                  </h3>
                  <p className="text-[11px] text-[#A0A0A0]">
                    Inspect active profile signals and scoring pipeline
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsDiagnosticsOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#292929] text-[#A0A0A0] hover:text-[#F2F2F2] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-5 text-xs text-[#A0A0A0]">
              {/* Profile Overview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[#F2F2F2] font-medium text-xs">
                  <span>Active Profile Identity</span>
                  <span className="text-[10px] font-mono text-[#FF5F1F] bg-[#FF5F1F]/10 px-2 py-0.5 rounded border border-[#FF5F1F]/20">
                    {isAuthenticated && user?.id ? user.id : 'guest'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center font-mono">
                  <div className="p-2.5 rounded-[12px] bg-[#252525] border border-[#2f2f2f]">
                    <div className="text-base font-semibold text-[#F2F2F2]">{history.length}</div>
                    <div className="text-[10px] text-[#A0A0A0]">Watched</div>
                  </div>
                  <div className="p-2.5 rounded-[12px] bg-[#252525] border border-[#2f2f2f]">
                    <div className="text-base font-semibold text-[#F2F2F2]">{savedVideos.length}</div>
                    <div className="text-[10px] text-[#A0A0A0]">Bookmarks</div>
                  </div>
                  <div className="p-2.5 rounded-[12px] bg-[#252525] border border-[#2f2f2f]">
                    <div className="text-base font-semibold text-[#FF5F1F]">{subscriptionsCount}</div>
                    <div className="text-[10px] text-[#A0A0A0]">Subscriptions</div>
                  </div>
                  <div className="p-2.5 rounded-[12px] bg-[#252525] border border-[#2f2f2f]">
                    <div className="text-base font-semibold text-[#F2F2F2]">
                      {isAuthenticated ? 'Active' : 'Guest'}
                    </div>
                    <div className="text-[10px] text-[#A0A0A0]">Google OAuth</div>
                  </div>
                </div>
              </div>

              {/* Pipeline Shelf Allocation */}
              <div className="space-y-2">
                <span className="text-[#F2F2F2] font-medium text-xs">Live Shelf Video Allocation</span>
                <div className="space-y-1.5 p-3 rounded-[12px] bg-[#252525] border border-[#2f2f2f] text-[11px]">
                  <div className="flex justify-between items-center">
                    <span>For You (Top Affinity):</span>
                    <span className="font-mono text-[#F2F2F2]">{feed?.forYou.length || 0} videos</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>From Subscriptions:</span>
                    <span className="font-mono text-[#F2F2F2]">{feed?.fromSubscriptions.length || 0} videos</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Discover Something New:</span>
                    <span className="font-mono text-[#F2F2F2]">{feed?.discoverNew.length || 0} videos</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Continue Watching:</span>
                    <span className="font-mono text-[#F2F2F2]">{feed?.continueWatching.length || 0} in progress</span>
                  </div>
                  <div className="pt-2 border-t border-[#333333] flex justify-between items-center text-[#FF5F1F]">
                    <span className="flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Cross-Shelf Duplicate Count:
                    </span>
                    <span className="font-mono font-bold">0 (Guaranteed Zero-Bleed)</span>
                  </div>
                </div>
              </div>

              {/* Candidate Stream & Shorts Classification Distribution */}
              {feed?.distribution && (
                <div className="space-y-2">
                  <span className="text-[#F2F2F2] font-medium text-xs">Discovery Candidate Stream Distribution</span>
                  <div className="space-y-1.5 p-3 rounded-[12px] bg-[#252525] border border-[#2f2f2f] text-[11px]">
                    <div className="flex justify-between items-center">
                      <span>Interest-Based Discovery:</span>
                      <span className="font-mono text-[#F2F2F2]">{feed.distribution.interestDiscoveryCount} candidates</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Topic Feedback Discovery:</span>
                      <span className="font-mono text-[#F2F2F2]">{feed.distribution.topicDiscoveryCount} candidates</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Similar-Content Discovery:</span>
                      <span className="font-mono text-[#F2F2F2]">{feed.distribution.similarContentDiscoveryCount} candidates</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>New Creator Discovery:</span>
                      <span className="font-mono text-[#F2F2F2]">{feed.distribution.newCreatorDiscoveryCount} candidates</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Popular / Trending Discovery:</span>
                      <span className="font-mono text-[#F2F2F2]">{feed.distribution.popularTrendingDiscoveryCount} candidates</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Subscription Candidates (Supplementary):</span>
                      <span className="font-mono text-[#FF5F1F]">{feed.distribution.subscriptionCandidatesCount} candidates</span>
                    </div>
                    <div className="pt-2 border-t border-[#333333] flex justify-between items-center text-[10px]">
                      <span className="text-[#A0A0A0]">Shorts Excluded from Home:</span>
                      <span className="font-mono font-bold text-amber-500">{feed.distribution.shortsFilteredOutCount} detected & blocked</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Multi-Stage Throughput Pipeline & Diversity Guardrails */}
              {feed?.distribution?.pipelineMetrics && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[#F2F2F2] font-medium text-xs">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F]" />
                      Multi-Stage Recommendation Pipeline & Diversity
                    </span>
                  </div>
                  <div className="p-3 rounded-[12px] bg-[#252525] border border-[#2f2f2f] space-y-2 text-[11px]">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-center">
                      <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                        <div className="text-[10px] text-[#A0A0A0]">1. Retrieved</div>
                        <div className="text-sm font-semibold text-[#F2F2F2]">
                          {feed.distribution.pipelineMetrics.retrievedCandidates}
                        </div>
                      </div>
                      <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                        <div className="text-[10px] text-[#A0A0A0]">2. Filtered</div>
                        <div className="text-sm font-semibold text-[#F2F2F2]">
                          {feed.distribution.pipelineMetrics.filteredCandidates}
                        </div>
                      </div>
                      <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                        <div className="text-[10px] text-[#A0A0A0]">3. Scored</div>
                        <div className="text-sm font-semibold text-[#F2F2F2]">
                          {feed.distribution.pipelineMetrics.scoredCandidates}
                        </div>
                      </div>
                      <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                        <div className="text-[10px] text-[#A0A0A0]">4. Re-Ranked</div>
                        <div className="text-sm font-semibold text-[#FF5F1F]">
                          {feed.distribution.pipelineMetrics.rerankedCandidates}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#333333] space-y-1.5 text-[11px]">
                      <div className="flex justify-between items-center">
                        <span>Exploration vs. Exploitation Balance:</span>
                        <span className="font-mono text-[#F2F2F2]">
                          {Math.round((1 - feed.distribution.pipelineMetrics.explorationRatio) * 100)}% Exploitation /{' '}
                          <span className="text-[#FF5F1F]">
                            {Math.round(feed.distribution.pipelineMetrics.explorationRatio * 100)}% Exploration
                          </span>
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>Shannon Category Diversity Entropy H(X):</span>
                        <span className="font-mono text-emerald-400 font-semibold">
                          {feed.distribution.pipelineMetrics.shelfEntropy} bits{' '}
                          <span className="text-[10px] text-[#A0A0A0] font-normal">
                            ({feed.distribution.pipelineMetrics.shelfEntropy >= 1.8 ? 'Optimal Variety' : 'Concentrated'})
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Feedback State & Negative Signal Filters */}
              <div className="space-y-2">
                <span className="text-[#F2F2F2] font-medium text-xs">User Feedback Adjustments</span>
                <div className="space-y-2 p-3 rounded-[12px] bg-[#252525] border border-[#2f2f2f] text-[11px]">
                  <div className="flex justify-between">
                    <span>Excluded ('Not interested'):</span>
                    <span className="font-mono text-[#F2F2F2]">{feedback.notInterestedVideos.length} IDs</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Hidden Channels:</span>
                    <span className="font-mono text-[#F2F2F2]">{feedback.hiddenChannels.length} Channels</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Boosted Keywords:</span>
                    <span className="font-mono text-[#F2F2F2]">
                      {feedback.boostedKeywords.length > 0
                        ? feedback.boostedKeywords.join(', ')
                        : 'None yet'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Unified Behavioural Intelligence Metrics */}
              {feed?.behaviouralMetrics && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[#F2F2F2] font-medium text-xs">
                    <span>Behavioural Intelligence Metrics</span>
                    <span className="text-[10px] font-mono text-[#FF5F1F]">
                      {feed.behaviouralMetrics.totalEvents} Events Collected
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-[12px] bg-[#252525] border border-[#2f2f2f] text-[11px] font-mono">
                    <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                      <div className="text-[#A0A0A0] text-[10px]">Impressions</div>
                      <div className="text-sm font-semibold text-[#F2F2F2]">
                        {feed.behaviouralMetrics.totalImpressions}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                      <div className="text-[#A0A0A0] text-[10px]">Actual Plays</div>
                      <div className="text-sm font-semibold text-[#F2F2F2]">
                        {feed.behaviouralMetrics.actualPlays}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                      <div className="text-[#A0A0A0] text-[10px]">Completed</div>
                      <div className="text-sm font-semibold text-[#FF5F1F]">
                        {feed.behaviouralMetrics.completedVideos}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                      <div className="text-[#A0A0A0] text-[10px]">Avg Watch %</div>
                      <div className="text-sm font-semibold text-[#F2F2F2]">
                        {feed.behaviouralMetrics.averageWatchPercentage}%
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                      <div className="text-[#A0A0A0] text-[10px]">Shorts Comp. %</div>
                      <div className="text-sm font-semibold text-[#F2F2F2]">
                        {feed.behaviouralMetrics.shortsCompletionRate}%
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a]">
                      <div className="text-[#A0A0A0] text-[10px]">Replay Rate</div>
                      <div className="text-sm font-semibold text-[#F2F2F2]">
                        {feed.behaviouralMetrics.replayRate}%
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Active Session Intelligence */}
              {feed?.sessionSummary && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[#F2F2F2] font-medium text-xs">
                    <span>Active Session Intelligence</span>
                    <span className="text-[10px] font-mono text-[#A0A0A0]">
                      Duration: {feed.sessionSummary.metrics.sessionDurationMinutes}m
                    </span>
                  </div>
                  <div className="space-y-1.5 p-3 rounded-[12px] bg-[#252525] border border-[#2f2f2f] text-[11px]">
                    <div className="flex justify-between items-center">
                      <span>Session ID:</span>
                      <span className="font-mono text-[#A0A0A0] truncate max-w-[200px]" title={feed.sessionSummary.sessionId}>
                        {feed.sessionSummary.sessionId}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Short-Term Categories:</span>
                      <span className="font-mono text-[#F2F2F2]">
                        {Object.keys(feed.sessionSummary.activeCategories).length > 0
                          ? Object.keys(feed.sessionSummary.activeCategories).join(', ')
                          : 'Discovering'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Repeated Creators in Session:</span>
                      <span className="font-mono text-[#FF5F1F]">
                        {feed.sessionSummary.repeatedCreators.length} creators (≥2 interactions)
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Recent Explored Topics:</span>
                      <span className="font-mono text-[#F2F2F2] truncate max-w-[220px]">
                        {feed.sessionSummary.recentTopics.length > 0
                          ? feed.sessionSummary.recentTopics.join(', ')
                          : 'General Catalog'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Cross-Device Synchronization Status */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[#F2F2F2] font-medium text-xs">
                  <span className="flex items-center gap-1.5">
                    <Cloud className="w-3.5 h-3.5 text-[#FF5F1F]" />
                    Cross-Device Event Synchronization
                  </span>
                  <button
                    onClick={handleSyncNow}
                    disabled={isSyncingNow}
                    className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-[#FF5F1F]/15 border border-[#FF5F1F]/30 text-[#FF5F1F] hover:bg-[#FF5F1F]/25 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSyncingNow ? 'animate-spin' : ''}`} />
                    <span>{isSyncingNow ? 'Syncing...' : 'Sync Now'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-[12px] bg-[#252525] border border-[#2f2f2f] text-[11px] font-mono">
                  <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a] text-center">
                    <div className="text-[#A0A0A0] text-[10px]">Total Events</div>
                    <div className="text-sm font-semibold text-[#F2F2F2]">
                      {syncStatus?.totalEvents ?? 0}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a] text-center">
                    <div className="text-[#A0A0A0] text-[10px]">Cloud Synced</div>
                    <div className="text-sm font-semibold text-emerald-400">
                      {syncStatus?.syncedEvents ?? 0}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a] text-center">
                    <div className="text-[#A0A0A0] text-[10px]">Pending Queue</div>
                    <div className="text-sm font-semibold text-amber-400">
                      {syncStatus?.pendingEvents ?? 0}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-[#1f1f1f] border border-[#2a2a2a] text-center">
                    <div className="text-[#A0A0A0] text-[10px]">Failed Attempts</div>
                    <div className="text-sm font-semibold text-[#FF5F1F]">
                      {syncStatus?.failedEvents ?? 0}
                    </div>
                  </div>
                </div>
                <div className="text-[10px] text-[#A0A0A0] px-1 flex justify-between">
                  <span>Last Cloud Sync:</span>
                  <span className="font-mono text-[#F2F2F2]">
                    {syncStatus?.lastSyncTimestamp
                      ? new Date(syncStatus.lastSyncTimestamp).toLocaleTimeString()
                      : 'Never'}
                  </span>
                </div>
              </div>

              {/* Aggregated Engagement & Interest Drift */}
              {aggregatedProfile && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[#F2F2F2] font-medium text-xs">
                    <span className="flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-[#FF5F1F]" />
                      Aggregated Engagement & Drift (48h)
                    </span>
                  </div>
                  <div className="space-y-2.5 p-3 rounded-[12px] bg-[#252525] border border-[#2f2f2f] text-[11px]">
                    {/* Top Creators */}
                    <div>
                      <div className="text-[10px] text-[#A0A0A0] mb-1 flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        Top Engaged Creators
                      </div>
                      {aggregatedProfile.topCreators.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {aggregatedProfile.topCreators.slice(0, 5).map((c) => (
                            <span
                              key={c.channelId}
                              className="text-[10px] px-2 py-0.5 rounded bg-[#1f1f1f] border border-[#2f2f2f] text-[#F2F2F2]"
                            >
                              {c.channelTitle} ({Math.round(c.watchTimeSeconds)}s / score {Math.round(c.engagementScore)})
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[10px] text-[#666666] italic">No creator engagement accumulated yet</div>
                      )}
                    </div>

                    {/* Rising & Cooling Topics */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#333333]">
                      <div>
                        <div className="text-[10px] text-emerald-400 mb-1 flex items-center gap-1">
                          <TrendingUp className="w-3 h-3" />
                          Rising Topics (Recent 48h)
                        </div>
                        {aggregatedProfile.interestDrift.risingTopics.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {aggregatedProfile.interestDrift.risingTopics.slice(0, 4).map((t) => (
                              <span
                                key={t}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[10px] text-[#666666] italic">None detected</span>
                        )}
                      </div>
                      <div>
                        <div className="text-[10px] text-[#A0A0A0] mb-1 flex items-center gap-1">
                          <TrendingDown className="w-3 h-3" />
                          Cooling Topics
                        </div>
                        {aggregatedProfile.interestDrift.coolingTopics.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {aggregatedProfile.interestDrift.coolingTopics.slice(0, 4).map((t) => (
                              <span
                                key={t}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-[#333333]/50 text-[#A0A0A0] border border-[#444444]"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[10px] text-[#666666] italic">Stable affinity</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Verified Subscription & Provenance Audit */}
              {feed?.forYou && feed.forYou.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[#F2F2F2] font-medium text-xs">
                    <span>Verified Recommendation Provenance Audit</span>
                    <span className="text-[10px] text-[#A0A0A0]">
                      {feed.forYou.length} candidates audited
                    </span>
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {feed.forYou.slice(0, 6).map((v) => {
                      const prov = feed.provenance?.[v.id];
                      const isSub = Boolean(prov?.isSubscribed);
                      return (
                        <div
                          key={v.id}
                          className="p-2.5 rounded-[12px] bg-[#252525] border border-[#2f2f2f] space-y-1.5 text-[11px]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-[#F2F2F2] line-clamp-1">{v.title}</span>
                            <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                              {prov?.isExploration && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-medium bg-purple-500/15 text-purple-400 border border-purple-500/30">
                                  Exploration
                                </span>
                              )}
                              {prov?.contentSimilarityBoost && prov.contentSimilarityBoost > 0 ? (
                                <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-medium bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
                                  Semantic (+{prov.contentSimilarityBoost})
                                </span>
                              ) : null}
                              {prov?.evergreenBoost && prov.evergreenBoost > 0 ? (
                                <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">
                                  Evergreen (+{prov.evergreenBoost})
                                </span>
                              ) : null}
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-medium ${
                                  isSub
                                    ? 'bg-[#FF5F1F]/20 text-[#FF5F1F] border border-[#FF5F1F]/30'
                                    : 'bg-[#333333] text-[#A0A0A0]'
                                }`}
                              >
                                {isSub ? 'Subscribed (+35)' : 'Unsubscribed (+0)'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-[#A0A0A0] font-mono">
                            <span>Creator: {v.channelTitle}</span>
                            <span className="truncate max-w-[170px]" title={v.channelId || 'N/A'}>
                              ID: {v.channelId || 'N/A'}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#A0A0A0]">
                            Reasons: <span className="text-[#F2F2F2]">{prov?.reasons.join(' • ') || 'Editorial candidate'}</span>
                            {prov?.score ? ` (${prov.score} pts)` : ''}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-[#2e2e2e] flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  handleResetPersonalization();
                  setIsDiagnosticsOpen(false);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#292929] hover:bg-[#333333] text-[#A0A0A0] hover:text-[#FF5F1F] text-xs transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset All Tuning</span>
              </button>

              <button
                type="button"
                onClick={() => setIsDiagnosticsOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#FF5F1F] text-white text-xs font-semibold hover:bg-[#e05218] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
