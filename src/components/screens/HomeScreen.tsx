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

  const {
    feed,
    isLoading: isRecLoading,
    isRefreshing: isRecRefreshing,
    error: recError,
    refreshFeed,
    clearPersonalization,
  } = useRecommendations();

  const { isAuthenticated, user, signIn } = useAuth();
  const { removeFromHistory } = useStorage();
  const { currentVideo, isPlayerOpen } = usePlayer();
  const hasMiniPlayer = Boolean(currentVideo && !isPlayerOpen);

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
        if (pageToken) {
          setCategoryVideos((prev) => [...prev, ...result.videos]);
        } else {
          setCategoryVideos(result.videos);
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

  const isFeedLoading = selectedCategory === 'All' ? isRecLoading : isCategoryLoading;
  const feedError = selectedCategory === 'All' ? recError : categoryError;

  return (
    <div
      className={`min-h-screen relative w-full ${
        hasMiniPlayer ? 'pb-36' : 'pb-24'
      }`}
    >
      {/* Category Pills (Horizontal scrollable) */}
      <CategoryPills
        selectedCategory={selectedCategory}
        onSelectCategory={(cat) => {
          triggerHaptic('selection');
          setSelectedCategory(cat);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        {/* Top Editorial Status & Control Bar */}
        <div className="pt-3.5 pb-2.5 flex items-center justify-between text-xs text-[#A0A0A0] border-b border-[#222222]/60">
          <div className="flex items-center gap-2 font-medium tracking-tight">
            {selectedCategory === 'All' ? (
              <>
                <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F]" />
                <span className="text-[#F2F2F2]">
                  {isAuthenticated && user?.name
                    ? `Curated for ${user.name.split(' ')[0]}`
                    : 'Editorial Feed'}
                </span>
                <span className="hidden sm:inline text-[#333333]">•</span>
                <span className="hidden sm:inline text-[#A0A0A0] text-[11px]">
                  Multi-Factor Affinity
                </span>
              </>
            ) : (
              <>
                <span className="text-[#FF5F1F] font-semibold">{selectedCategory}</span>
                <span className="text-[#A0A0A0]">Curated Channel & Topic Catalog</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {selectedCategory === 'All' && (
              <button
                onClick={handleResetPersonalization}
                disabled={isRecLoading || isRecRefreshing}
                className="hidden sm:flex items-center gap-1.5 py-1 px-2.5 rounded-full hover:bg-[#222222] text-[#A0A0A0] hover:text-[#F2F2F2] active:scale-95 transition-all"
                title="Reset personal recommendations tuning"
              >
                <RotateCcw className="w-3 h-3 text-[#A0A0A0]" />
                <span className="text-[11px]">Reset Tuning</span>
              </button>
            )}

            <button
              onClick={handleRefresh}
              disabled={isFeedLoading || isRecRefreshing}
              className="flex items-center gap-1.5 py-1 px-2.5 rounded-full hover:bg-[#222222] text-[#A0A0A0] hover:text-[#F2F2F2] active:scale-95 transition-all"
              aria-label="Refresh feed"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isRecRefreshing ? 'animate-spin text-[#FF5F1F]' : ''
                }`}
              />
              <span className="text-[11px] font-medium">Refresh</span>
            </button>
          </div>
        </div>

        {/* LOADING STATE */}
        {isFeedLoading ? (
          <div className="space-y-8 pt-4">
            <div className="space-y-3">
              <div className="h-5 w-40 bg-[#222222] rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                {[1, 2, 3, 4].map((i) => (
                  <SkeletonCard key={i} />
                ))}
              </div>
            </div>
            <div className="space-y-3">
              <div className="h-5 w-48 bg-[#222222] rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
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
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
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
                  <div className="py-6 flex justify-center items-center gap-2 text-xs text-[#A0A0A0]">
                    <div className="w-4 h-4 border-2 border-[#FF5F1F] border-t-transparent rounded-full animate-spin" />
                    <span>Loading more editorial...</span>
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
              description="Curating your personalized editorial recommendations..."
              actionLabel="Refresh"
              onAction={handleRefresh}
            />
          </div>
        ) : (
          /* 5-SECTION PERSONALIZED EDITORIAL HOME FEED */
          <div className="space-y-10 sm:space-y-12 pt-4">
            {/* ----------------------------------------------------------- */}
            {/* SECTION 4: CONTINUE WATCHING (Placed prominently if active) */}
            {/* ----------------------------------------------------------- */}
            {feed.continueWatching && feed.continueWatching.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#FF5F1F]" />
                    <h2 className="text-base sm:text-lg font-semibold text-[#F2F2F2] tracking-tight">
                      Continue Watching
                    </h2>
                  </div>
                  <span className="text-[11px] text-[#A0A0A0]">
                    {feed.continueWatching.length} in progress
                  </span>
                </div>

                {/* Horizontal scroll on mobile / clean grid on larger screens */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {feed.continueWatching.map((item) => (
                    <VideoCard
                      key={item.id}
                      video={item}
                      variant="compact"
                      onShowToast={onShowToast}
                      onRemove={() => {
                        removeFromHistory(item.id);
                        onShowToast('Removed from Continue Watching');
                      }}
                      removeLabel="Dismiss"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* ----------------------------------------------------------- */}
            {/* SECTION 1: FOR YOU (Top Personalized Selections)             */}
            {/* ----------------------------------------------------------- */}
            {feed.forYou && feed.forYou.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#FF5F1F]" />
                      <h2 className="text-base sm:text-lg font-semibold text-[#F2F2F2] tracking-tight">
                        For You
                      </h2>
                    </div>
                    <p className="text-xs text-[#A0A0A0]">
                      Curated selections aligned with your visual interests and watch history
                    </p>
                  </div>
                </div>

                {/* Featured Top Recommendations Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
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

            {/* ----------------------------------------------------------- */}
            {/* SECTION 2: FROM YOUR SUBSCRIPTIONS                           */}
            {/* ----------------------------------------------------------- */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Radio className="w-4 h-4 text-[#FF5F1F]" />
                    <h2 className="text-base sm:text-lg font-semibold text-[#F2F2F2] tracking-tight">
                      {isAuthenticated ? 'From Your Subscriptions' : 'Creator Spotlight'}
                    </h2>
                  </div>
                  <p className="text-xs text-[#A0A0A0]">
                    {isAuthenticated
                      ? 'Latest dispatches and releases from channels you follow'
                      : 'Hand-picked independent creators and verified editorial auteurs'}
                  </p>
                </div>

                {!isAuthenticated && (
                  <button
                    onClick={() => signIn('consent')}
                    className="flex items-center gap-1.5 text-xs text-[#FF5F1F] hover:underline font-medium"
                  >
                    <span>Connect Google</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {feed.fromSubscriptions && feed.fromSubscriptions.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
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
                  <p className="text-xs text-[#A0A0A0]">
                    No recent uploads detected from your subscribed channels.
                  </p>
                </div>
              )}
            </section>

            {/* ----------------------------------------------------------- */}
            {/* SECTION 3: DISCOVER SOMETHING NEW                            */}
            {/* ----------------------------------------------------------- */}
            {feed.discoverNew && feed.discoverNew.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Compass className="w-4 h-4 text-[#FF5F1F]" />
                      <h2 className="text-base sm:text-lg font-semibold text-[#F2F2F2] tracking-tight">
                        Discover Something New
                      </h2>
                      <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-[#FF5F1F]/15 text-[#FF5F1F] border border-[#FF5F1F]/30">
                        Fresh Horizons
                      </span>
                    </div>
                    <p className="text-xs text-[#A0A0A0]">
                      Independent creators and unexpected subjects outside your usual sphere
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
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

            {/* ----------------------------------------------------------- */}
            {/* SECTION 5: EXPLORE TOPICS                                    */}
            {/* ----------------------------------------------------------- */}
            {feed.exploreTopics && feed.exploreTopics.length > 0 && (
              <section className="space-y-6">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#FF5F1F]" />
                    <h2 className="text-base sm:text-lg font-semibold text-[#F2F2F2] tracking-tight">
                      Explore Topics
                    </h2>
                  </div>
                  <p className="text-xs text-[#A0A0A0]">
                    Focused editorial dives into distinct disciplines
                  </p>
                </div>

                {feed.exploreTopics.map((shelf) => (
                  <div key={shelf.category} className="space-y-3">
                    <div className="flex items-center justify-between pb-1 border-b border-[#222222]">
                      <h3 className="text-sm font-semibold text-[#F2F2F2] tracking-tight flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FF5F1F]" />
                        <span>{shelf.category}</span>
                      </h3>
                      <button
                        onClick={() => {
                          triggerHaptic('selection');
                          setSelectedCategory(shelf.category);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="text-[11px] text-[#A0A0A0] hover:text-[#FF5F1F] flex items-center gap-1 transition-colors"
                      >
                        <span>View All {shelf.category}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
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
    </div>
  );
};
