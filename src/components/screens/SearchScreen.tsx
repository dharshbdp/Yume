import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Search, X, SlidersHorizontal, Clock, Sparkles, AlertCircle, Check } from 'lucide-react';
import { VideoCard } from '../common/VideoCard';
import { SkeletonCard } from '../common/SkeletonCard';
import { EmptyState } from '../common/EmptyState';
import { searchVideos, fetchSearchSuggestions } from '../../api/youtube';
import { SEARCH_SUGGESTIONS } from '../../api/mockData';
import { Video, SearchSortFilter, SearchTypeFilter, SearchDurationFilter, SearchFilters } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import { usePlayer } from '../../context/PlayerContext';
import { useAuth } from '../../context/AuthContext';
import { recordBehaviouralEvent } from '../../engine/telemetry';

interface SearchScreenProps {
  onShowToast: (message: string) => void;
}

function getSearchHistoryKey(accountId?: string | null): string {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  return `yume_recent_searches_${sanitized}`;
}

const loadStoredSearches = (key: string): string[] => {
  try {
    let stored = localStorage.getItem(key);
    // Legacy migration for guest searches
    if (!stored && key === 'yume_recent_searches_guest') {
      const legacy = localStorage.getItem('yume_recent_searches');
      if (legacy) {
        localStorage.setItem(key, legacy);
        stored = legacy;
      }
    }
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
};

export const SearchScreen: React.FC<SearchScreenProps> = ({ onShowToast }) => {
  const { user } = useAuth();
  const accountId = user?.id || 'guest';
  const searchHistoryKey = getSearchHistoryKey(accountId);

  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [sortBy, setSortBy] = useState<SearchSortFilter>('relevance');
  const [pendingSortBy, setPendingSortBy] = useState<SearchSortFilter>('relevance');
  const [typeFilter, setTypeFilter] = useState<SearchTypeFilter>('all');
  const [pendingTypeFilter, setPendingTypeFilter] = useState<SearchTypeFilter>('all');
  const [durationFilter, setDurationFilter] = useState<SearchDurationFilter>('any');
  const [pendingDurationFilter, setPendingDurationFilter] = useState<SearchDurationFilter>('any');

  const [results, setResults] = useState<Video[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadStoredSearches(searchHistoryKey));
  const [searchError, setSearchError] = useState<string | null>(null);
  const [liveSuggestions, setLiveSuggestions] = useState<string[]>([]);
  const [isInputFocused, setIsInputFocused] = useState<boolean>(false);

  // Live debounced search suggestions as user types
  useEffect(() => {
    if (!query.trim() || query.trim().length < 2) {
      setLiveSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      const suggestions = await fetchSearchSuggestions(query);
      setLiveSuggestions(suggestions);
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  // Re-hydrate recent searches when active account switches
  useEffect(() => {
    setRecentSearches(loadStoredSearches(searchHistoryKey));
  }, [searchHistoryKey]);

  const { currentVideo, isPlayerOpen } = usePlayer();
  const hasMiniPlayer = Boolean(currentVideo && !isPlayerOpen);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Automatically focus search input when entering the Search screen without active query
  useEffect(() => {
    if (!activeQuery) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [activeQuery]);

  const saveRecentSearch = (searchTerm: string) => {
    if (!searchTerm.trim()) return;
    const term = searchTerm.trim();
    setRecentSearches((prev) => {
      const updated = [term, ...prev.filter((item) => item !== term)].slice(0, 8);
      try {
        localStorage.setItem(searchHistoryKey, JSON.stringify(updated));
      } catch (e) {
        // ignore
      }
      return updated;
    });
  };

  const removeRecentSearch = (e: React.MouseEvent, term: string) => {
    e.stopPropagation();
    triggerHaptic('light');
    setRecentSearches((prev) => {
      const updated = prev.filter((t) => t !== term);
      try {
        localStorage.setItem(searchHistoryKey, JSON.stringify(updated));
      } catch (e) {
        // ignore
      }
      return updated;
    });
  };

  const executeSearch = async (
    searchTerm: string,
    filters: SearchSortFilter | SearchFilters = { sortBy, type: typeFilter, duration: durationFilter },
    pageToken?: string
  ) => {
    if (!searchTerm.trim()) return;
    setLiveSuggestions([]);
    setIsInputFocused(false);
    setSearchError(null);

    if (pageToken) {
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
      setActiveQuery(searchTerm);
      saveRecentSearch(searchTerm);
      recordBehaviouralEvent(user?.id || 'guest', {
        eventType: 'SEARCH_PERFORMED',
        sourceShelf: 'search',
        metadata: {
          query: searchTerm.trim(),
          sortBy,
          typeFilter,
          durationFilter,
        },
      });
    }

    try {
      const res = await searchVideos(searchTerm.trim(), filters, pageToken);
      if (res.error) {
        setSearchError(res.error);
      }
      if (pageToken) {
        setResults((prev) => [...prev, ...res.videos]);
      } else {
        setResults(res.videos);
      }
      setNextPageToken(res.nextPageToken);
    } catch (err: any) {
      console.error('Search error:', err);
      setSearchError(err?.message || 'Search failed. Please check your network.');
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      triggerHaptic('light');
      executeSearch(query);
      (document.activeElement as HTMLElement)?.blur?.();
    }
  };

  const hasActiveFilters = sortBy !== 'relevance' || typeFilter !== 'all' || durationFilter !== 'any';

  const handleOpenFilters = () => {
    triggerHaptic('selection');
    setPendingSortBy(sortBy);
    setPendingTypeFilter(typeFilter);
    setPendingDurationFilter(durationFilter);
    setIsBottomSheetOpen(true);
  };

  const handleApplyFilters = () => {
    triggerHaptic('light');
    setSortBy(pendingSortBy);
    setTypeFilter(pendingTypeFilter);
    setDurationFilter(pendingDurationFilter);
    setIsBottomSheetOpen(false);
    if (activeQuery) {
      executeSearch(activeQuery, {
        sortBy: pendingSortBy,
        type: pendingTypeFilter,
        duration: pendingDurationFilter,
      });
    }
  };

  const handleClear = () => {
    triggerHaptic('selection');
    setQuery('');
    setActiveQuery('');
    setResults([]);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  };

  return (
    <div
      className={`min-h-screen relative w-full ${hasMiniPlayer ? 'pb-safe-nav-player lg:pb-24' : 'pb-safe-nav lg:pb-14'}`}
    >
      <div className="max-w-7xl mx-auto yume-safe-x">
        
        {/* Sticky Floating Search Bar (clears Header height in both portrait and landscape) */}
        <div className="yume-sticky-search sticky top-[56px] sm:top-[64px] z-20 pt-2 pb-2.5 bg-[#191919]/92 backdrop-blur-md">
          <form onSubmit={handleSubmit} className="relative flex items-center gap-2 max-w-7xl mx-auto">
            <div className="relative flex-1 yume-glass yume-glass--dark rounded-full flex items-center min-h-[46px]">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#D0D0D0] z-10 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck="false"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setIsInputFocused(true)}
                placeholder="Search cinema, creators, 4K..."
                className="relative z-10 w-full bg-transparent rounded-full pl-11 pr-11 py-2.5 min-h-[46px] text-xs sm:text-sm text-[#F2F2F2] placeholder-[#A0A0A0]/70 yume-glass-focus"
              />
              {query && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="relative z-10 mr-1 text-[#A0A0A0] hover:text-[#F2F2F2] min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center yume-glass-press yume-glass-focus shrink-0"
                  aria-label="Clear query"
                >
                  <X className="w-4 h-4 relative z-10" />
                </button>
              )}

              {/* Live Search Suggestions Dropdown */}
              {isInputFocused && liveSuggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 yume-glass yume-glass--dark rounded-2xl overflow-hidden z-40 max-h-60 overflow-y-auto no-scrollbar animate-fade-in">
                  {liveSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        triggerHaptic('selection');
                        setQuery(suggestion);
                        executeSearch(suggestion);
                        (document.activeElement as HTMLElement)?.blur?.();
                      }}
                      className="relative z-10 w-full min-h-[44px] text-left px-4 py-2.5 text-xs text-[#F2F2F2] hover:bg-white/10 flex items-center gap-2.5 border-b border-white/10 last:border-b-0 transition-opacity"
                    >
                      <Search className="w-3.5 h-3.5 text-[#FF5F1F] shrink-0" />
                      <span className="truncate">{suggestion}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Filter Bottom Sheet Trigger */}
            <button
              type="button"
              onClick={handleOpenFilters}
              className={`relative rounded-full min-w-[46px] min-h-[46px] flex items-center justify-center shrink-0 yume-glass yume-glass-press yume-glass-focus ${
                hasActiveFilters
                  ? 'yume-glass--accent text-white'
                  : 'yume-glass--dark text-[#E5E5E5] hover:text-[#FF5F1F]'
              }`}
              aria-label="Search filters"
              title="Search filters"
            >
              <SlidersHorizontal className="w-4 h-4 relative z-10" />
              {hasActiveFilters && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-white rounded-full z-10" />
              )}
            </button>
        </form>
      </div>

        {/* When no active query, show Search Suggestions & Recent Searches */}
        {!activeQuery && !isLoading && (
          <div className="mt-6 space-y-6 max-w-2xl">
            {/* Recent Searches */}
            {recentSearches.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h4 className="text-xs font-semibold text-[#F2F2F2] uppercase tracking-wider">
                    Recent Searches
                  </h4>
                  <button
                    onClick={() => {
                      triggerHaptic('light');
                      setRecentSearches([]);
                      localStorage.removeItem(searchHistoryKey);
                    }}
                    className="text-[11px] text-[#A0A0A0] hover:text-[#FF5F1F] transition-colors py-1"
                  >
                    Clear All
                  </button>
                </div>
                <div className="space-y-1.5">
                  {recentSearches.map((term) => (
                    <div
                      key={term}
                      onClick={() => {
                        triggerHaptic('selection');
                        setQuery(term);
                        executeSearch(term);
                        (document.activeElement as HTMLElement)?.blur?.();
                      }}
                      className="flex items-center justify-between py-2 px-3 bg-[#222222]/60 hover:bg-[#222222] rounded-xl cursor-pointer text-xs text-[#F2F2F2] group transition-colors min-h-[40px]"
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <Clock className="w-3.5 h-3.5 text-[#A0A0A0] group-hover:text-[#FF5F1F] transition-colors shrink-0" />
                        <span className="truncate">{term}</span>
                      </div>
                      <button
                        onClick={(e) => removeRecentSearch(e, term)}
                        className="p-1.5 text-[#A0A0A0] hover:text-[#FF5F1F] transition-colors min-w-[32px] min-h-[32px] flex items-center justify-center shrink-0"
                        title="Remove term"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Suggested Exploration Queries */}
            <div>
              <h4 className="text-xs font-semibold text-[#F2F2F2] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#FF5F1F]" />
                <span>Suggested Explorations</span>
              </h4>
              <div className="flex flex-wrap gap-2">
                {SEARCH_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    onClick={() => {
                      triggerHaptic('selection');
                      setQuery(suggestion);
                      executeSearch(suggestion);
                      (document.activeElement as HTMLElement)?.blur?.();
                    }}
                    className="px-3.5 py-2 rounded-full text-xs bg-[#222222] border border-[#2e2e2e] text-[#A0A0A0] hover:text-[#F2F2F2] hover:border-[#FF5F1F]/40 transition-all active:scale-95 min-h-[36px] flex items-center justify-center"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Search Results Feed */}
        <div className="mt-5">
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
              {[1, 2, 3, 4].map((i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          ) : searchError ? (
            <EmptyState
              icon={AlertCircle}
              title="Search Error"
              description={searchError}
              actionLabel="Retry Search"
              onAction={() => executeSearch(activeQuery)}
            />
          ) : activeQuery && results.length === 0 ? (
            <EmptyState
              icon={AlertCircle}
              title="No Results Found"
              description={`We couldn't find any editorial videos matching "${activeQuery}". Try different keywords or adjust your filters.`}
              actionLabel="Clear Search"
              onAction={handleClear}
            />
          ) : (
            results.length > 0 && (
              <>
                <div className="flex items-center justify-between text-xs text-[#A0A0A0] pb-3">
                  <span className="truncate pr-2">
                    Results for <strong className="text-[#F2F2F2]">"{activeQuery}"</strong>
                  </span>
                  <button
                    onClick={handleOpenFilters}
                    className="flex items-center gap-1 text-[#FF5F1F] hover:underline shrink-0"
                  >
                    <span className="capitalize">{sortBy}</span>
                    <SlidersHorizontal className="w-3 h-3" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
                  {results.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      variant="large"
                      onShowToast={onShowToast}
                    />
                  ))}
                </div>

                {nextPageToken && (
                  <div className="pt-8 flex justify-center">
                    <button
                      onClick={() => executeSearch(activeQuery, { sortBy, type: typeFilter, duration: durationFilter }, nextPageToken)}
                      disabled={isLoadingMore}
                      className="px-6 py-2.5 rounded-full text-xs font-semibold bg-[#222222] hover:bg-[#292929] text-[#F2F2F2] border border-[#333333] hover:border-[#FF5F1F]/50 transition-all active:scale-95 disabled:opacity-50 min-h-[44px]"
                    >
                      {isLoadingMore ? 'Loading more...' : 'Load More Results'}
                    </button>
                  </div>
                )}
              </>
            )
          )}
        </div>

      </div>

      {/* Mobile-Friendly Bottom Sheet for Filters */}
      {isBottomSheetOpen && (
        <div 
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setIsBottomSheetOpen(false)}
        >
          <div 
            className="w-full max-w-md mx-auto max-h-[90dvh] flex flex-col bg-[#222222] border-t border-[#333333] rounded-t-[22px] p-5 pb-[max(env(safe-area-inset-bottom),20px)] shadow-2xl animate-slide-up overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sheet Handle */}
            <div className="w-10 h-1 bg-[#444444] rounded-full mx-auto mb-4" />

            {/* Sheet Title */}
            <div className="flex items-center justify-between pb-3 border-b border-[#2e2e2e]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#FF5F1F]" />
                <h3 className="text-sm font-semibold text-[#F2F2F2]">Search Filters</h3>
              </div>
              <button
                onClick={() => setIsBottomSheetOpen(false)}
                className="p-1.5 text-[#A0A0A0] hover:text-[#F2F2F2] min-w-[36px] min-h-[36px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sheet Scrollable Body */}
            <div className="py-3 flex-1 overflow-y-auto space-y-5 pr-1">
              
              {/* 1. Content Type Filter */}
              <div>
                <p className="text-xs font-medium text-[#A0A0A0] mb-2 uppercase tracking-wider">
                  Content Type
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'all', title: 'All Formats' },
                      { id: 'video', title: 'Videos Only' },
                      { id: 'channel', title: 'Channels' },
                      { id: 'playlist', title: 'Playlists' },
                    ] as const
                  ).map((option) => {
                    const isSelected = pendingTypeFilter === option.id;
                    return (
                      <div
                        key={option.id}
                        onClick={() => {
                          triggerHaptic('selection');
                          setPendingTypeFilter(option.id);
                        }}
                        className={`flex items-center justify-between p-3 rounded-xl cursor-pointer border transition-all min-h-[44px] ${
                          isSelected
                            ? 'bg-[#292929] border-[#FF5F1F] text-[#F2F2F2]'
                            : 'bg-[#191919] border-[#2e2e2e] text-[#A0A0A0] hover:border-[#383838]'
                        }`}
                      >
                        <span className="text-xs font-semibold">{option.title}</span>
                        {isSelected && (
                          <div className="w-4 h-4 rounded-full bg-[#FF5F1F] flex items-center justify-center text-white shrink-0">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. Duration Filter */}
              {(pendingTypeFilter === 'all' || pendingTypeFilter === 'video') && (
                <div>
                  <p className="text-xs font-medium text-[#A0A0A0] mb-2 uppercase tracking-wider">
                    Duration
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'any', title: 'Any Duration' },
                        { id: 'short', title: 'Under 4 min' },
                        { id: 'medium', title: '4 - 20 min' },
                        { id: 'long', title: 'Over 20 min' },
                      ] as const
                    ).map((option) => {
                      const isSelected = pendingDurationFilter === option.id;
                      return (
                        <div
                          key={option.id}
                          onClick={() => {
                            triggerHaptic('selection');
                            setPendingDurationFilter(option.id);
                          }}
                          className={`flex items-center justify-between p-3 rounded-xl cursor-pointer border transition-all min-h-[44px] ${
                            isSelected
                              ? 'bg-[#292929] border-[#FF5F1F] text-[#F2F2F2]'
                              : 'bg-[#191919] border-[#2e2e2e] text-[#A0A0A0] hover:border-[#383838]'
                          }`}
                        >
                          <span className="text-xs font-semibold">{option.title}</span>
                          {isSelected && (
                            <div className="w-4 h-4 rounded-full bg-[#FF5F1F] flex items-center justify-center text-white shrink-0">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 3. Sort Options */}
              <div>
                <p className="text-xs font-medium text-[#A0A0A0] mb-2 uppercase tracking-wider">
                  Sort By
                </p>
                <div className="space-y-2">
                  {(
                    [
                      { id: 'relevance', title: 'Relevance', desc: 'Best matching search results' },
                      { id: 'date', title: 'Upload Date', desc: 'Recently published editorial videos' },
                      { id: 'viewCount', title: 'View Count', desc: 'Most viewed content' },
                    ] as const
                  ).map((option) => {
                    const isSelected = pendingSortBy === option.id;
                    return (
                      <div
                        key={option.id}
                        onClick={() => {
                          triggerHaptic('selection');
                          setPendingSortBy(option.id);
                        }}
                        className={`flex items-center justify-between p-3 rounded-xl cursor-pointer border transition-all min-h-[46px] ${
                          isSelected
                            ? 'bg-[#292929] border-[#FF5F1F] text-[#F2F2F2]'
                            : 'bg-[#191919] border-[#2e2e2e] text-[#A0A0A0] hover:border-[#383838]'
                        }`}
                      >
                        <div>
                          <p className="text-xs font-semibold">{option.title}</p>
                          <p className="text-[11px] text-[#A0A0A0] mt-0.5">{option.desc}</p>
                        </div>
                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-[#FF5F1F] flex items-center justify-center text-white shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* Actions */}
            <div className="pt-3 border-t border-[#2e2e2e] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setPendingSortBy('relevance');
                  setPendingTypeFilter('all');
                  setPendingDurationFilter('any');
                }}
                className="px-4 py-2.5 rounded-xl text-xs font-medium text-[#A0A0A0] hover:text-[#F2F2F2] min-h-[44px]"
              >
                Reset
              </button>

              <button
                type="button"
                onClick={handleApplyFilters}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold bg-[#FF5F1F] hover:bg-[#e65115] text-white shadow-md transition-all active:scale-95 min-h-[44px]"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
