import React, { useState, useEffect, useRef, useCallback } from 'react';
import { RefreshCw, Sparkles, AlertCircle } from 'lucide-react';
import { CategoryPills } from '../common/CategoryPills';
import { VideoCard } from '../common/VideoCard';
import { SkeletonCard } from '../common/SkeletonCard';
import { EmptyState } from '../common/EmptyState';
import { fetchVideosByCategory } from '../../api/youtube';
import { Video, Category } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { usePlayer } from '../../context/PlayerContext';

interface HomeScreenProps {
  onShowToast: (message: string) => void;
}

const PULL_THRESHOLD = 65;

export const HomeScreen: React.FC<HomeScreenProps> = ({ onShowToast }) => {
  const [selectedCategory, setSelectedCategory] = useState<Category>('All');
  const [videos, setVideos] = useState<Video[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const { currentVideo, isPlayerOpen } = usePlayer();
  const hasMiniPlayer = Boolean(currentVideo && !isPlayerOpen);

  // Pull-to-refresh state
  const [pullDistance, setPullDistance] = useState(0);
  const touchStartY = useRef(0);
  const isPulling = useRef(false);

  // Infinite scroll observer
  const observerTarget = useRef<HTMLDivElement>(null);

  const loadFeed = async (category: Category, pageToken?: string, refresh: boolean = false) => {
    if (refresh) {
      setIsRefreshing(true);
    } else if (pageToken) {
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
    }
    setError(null);

    try {
      const result = await fetchVideosByCategory(category, pageToken);
      if (pageToken) {
        setVideos((prev) => [...prev, ...result.videos]);
      } else {
        setVideos(result.videos);
      }
      setNextPageToken(result.nextPageToken);
    } catch (err) {
      console.error(err);
      setError('Could not load the editorial feed. Please check your network.');
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
      setIsRefreshing(false);
      setPullDistance(0);
    }
  };

  useEffect(() => {
    loadFeed(selectedCategory);
  }, [selectedCategory]);

  const handleRefresh = useCallback(() => {
    triggerHaptic('medium');
    loadFeed(selectedCategory, undefined, true);
  }, [selectedCategory]);

  const handleLoadMore = useCallback(() => {
    if (!isLoadingMore && nextPageToken && !isLoading) {
      loadFeed(selectedCategory, nextPageToken);
    }
  }, [isLoadingMore, nextPageToken, isLoading, selectedCategory]);

  // Touch event handlers for mobile pull-to-refresh
  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY <= 1) {
      touchStartY.current = e.touches[0].clientY;
      isPulling.current = true;
    } else {
      isPulling.current = false;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isPulling.current || isRefreshing) return;
    const currentY = e.touches[0].clientY;
    const diff = currentY - touchStartY.current;

    // If swiping upwards, user is scrolling down through videos - cancel pull gesture immediately
    if (diff < 0) {
      isPulling.current = false;
      if (pullDistance > 0) setPullDistance(0);
      return;
    }

    if (diff > 8 && window.scrollY <= 1) {
      const dampened = Math.min((diff - 8) * 0.4, 80);
      setPullDistance(dampened);
    }
  };

  const handleTouchEnd = () => {
    if (!isPulling.current || isRefreshing) return;
    isPulling.current = false;

    if (pullDistance >= PULL_THRESHOLD) {
      handleRefresh();
    } else {
      setPullDistance(0);
    }
  };

  // Infinite scroll intersection observer
  useEffect(() => {
    const target = observerTarget.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && nextPageToken && !isLoadingMore && !isLoading) {
          handleLoadMore();
        }
      },
      { rootMargin: '300px' }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [nextPageToken, isLoadingMore, isLoading, handleLoadMore]);

  return (
    <div
      className={`min-h-screen relative w-full ${
        hasMiniPlayer ? 'pb-36' : 'pb-24'
      }`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{ touchAction: 'pan-y' }}
    >
      {/* Visual Pull-To-Refresh Indicator */}
      <div
        className="w-full flex items-center justify-center overflow-hidden transition-all duration-200 pointer-events-none"
        style={{
          height: `${pullDistance}px`,
          opacity: pullDistance > 10 ? Math.min(pullDistance / PULL_THRESHOLD, 1) : 0,
        }}
      >
        <div className="flex items-center gap-2 bg-[#222222] border border-[#333333] px-3.5 py-1.5 rounded-full shadow-lg">
          <RefreshCw
            className={`w-3.5 h-3.5 text-[#FF5F1F] ${
              pullDistance >= PULL_THRESHOLD || isRefreshing ? 'animate-spin' : ''
            }`}
          />
          <span className="text-[11px] font-medium text-[#F2F2F2]">
            {pullDistance >= PULL_THRESHOLD ? 'Release to refresh' : 'Pull to refresh'}
          </span>
        </div>
      </div>

      {/* Category Filter Bar (Horizontally scrollable) */}
      <CategoryPills
        selectedCategory={selectedCategory}
        onSelectCategory={(cat) => {
          triggerHaptic('selection');
          setSelectedCategory(cat);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Main Container - Optimized for mobile viewport efficiency */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        {/* Editorial Feed Header */}
        <div className="pt-3.5 pb-2 flex items-center justify-between text-xs text-[#A0A0A0]">
          <div className="flex items-center gap-1.5 font-medium tracking-tight">
            <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F]" />
            <span>Curated for {selectedCategory}</span>
          </div>

          <button
            onClick={handleRefresh}
            disabled={isRefreshing || isLoading}
            className="flex items-center gap-1.5 py-1 px-2.5 rounded-full hover:bg-[#222222] text-[#A0A0A0] hover:text-[#F2F2F2] active:scale-95 transition-all"
            aria-label="Refresh feed"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#FF5F1F]' : ''}`}
            />
            <span className="text-[11px] font-medium">Refresh</span>
          </button>
        </div>

        {/* Feed: 1 column on mobile with full viewport width, multi-column on desktop */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6 pt-1">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={AlertCircle}
            title="Failed to Load Feed"
            description={error}
            actionLabel="Try Again"
            onAction={handleRefresh}
          />
        ) : videos.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="No Videos in this Category"
            description="Explore other categories or check back shortly."
            actionLabel="View All"
            onAction={() => setSelectedCategory('All')}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6 pt-1">
              {videos.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  variant="large"
                  onShowToast={onShowToast}
                />
              ))}
            </div>

            {/* Infinite Scroll Sentinel */}
            <div ref={observerTarget} className="h-10 w-full" />

            {/* Loading more spinner */}
            {isLoadingMore && (
              <div className="py-6 flex justify-center items-center gap-2 text-xs text-[#A0A0A0]">
                <div className="w-4 h-4 border-2 border-[#FF5F1F] border-t-transparent rounded-full animate-spin" />
                <span>Loading more editorial...</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
