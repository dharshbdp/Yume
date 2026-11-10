import React, { useState, useEffect } from 'react';
import { Sparkles, RefreshCw, AlertCircle, Compass } from 'lucide-react';
import { Video } from '../../types';
import { searchVideos } from '../../api/youtube';
import { fetchSubscriptionsFeed } from '../../api/youtubeAuthenticated';
import { ShortsPlayer } from '../player/ShortsPlayer';
import { useAuth } from '../../context/AuthContext';
import { loadTelemetryEvents } from '../../engine/telemetry';
import { buildShortsProfile } from '../../engine/shortsProfiler';
import { rankShorts } from '../../engine/shortsScorer';

interface ShortsScreenProps {
  onShowToast: (message: string) => void;
}

export const ShortsScreen: React.FC<ShortsScreenProps> = ({ onShowToast }) => {
  const { user, isAuthenticated } = useAuth();
  const accountId = user?.id || 'guest';

  const [shorts, setShorts] = useState<Video[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAndRankShorts = async () => {
    setIsLoading(true);
    setError(null);

    try {
      // 1. Fetch genuine vertical Shorts candidates from YouTube
      const candidates: Video[] = [];

      // A. If authenticated, check subscribed creators' uploads for Shorts
      if (isAuthenticated) {
        try {
          const subFeed = await fetchSubscriptionsFeed();
          const subShorts = (subFeed.videos || []).filter(
            (v) =>
              v.contentKind === 'short' ||
              (v.title && v.title.toLowerCase().includes('#shorts')) ||
              (typeof v.durationSeconds === 'number' && v.durationSeconds > 0 && v.durationSeconds <= 60)
          );
          candidates.push(...subShorts.map((v) => ({ ...v, contentKind: 'short' as const })));
        } catch {
          // Subscriptions feed might not be available or fail, continue with general discovery
        }
      }

      // B. Query live YouTube vertical Shorts candidates
      const searchRes = await searchVideos('shorts #shorts', {
        sortBy: 'relevance',
        type: 'video',
        duration: 'short',
      });

      const discoveredShorts = (searchRes.videos || []).filter(
        (v) =>
          v.contentKind === 'short' ||
          (v.title && v.title.toLowerCase().includes('#shorts')) ||
          (typeof v.durationSeconds === 'number' && v.durationSeconds > 0 && v.durationSeconds <= 60) ||
          !v.durationSeconds // YouTube Shorts from mobile/lockup renderer often omit duration in minutes
      );

      for (const item of discoveredShorts) {
        if (!candidates.some((c) => c.id === item.id)) {
          candidates.push({
            ...item,
            contentKind: 'short' as const,
          });
        }
      }

      if (candidates.length === 0) {
        setShorts([]);
        return;
      }

      // 2. Build isolated Shorts profile
      const telemetry = loadTelemetryEvents(accountId);
      const shortsProfile = buildShortsProfile({
        accountId,
        telemetryEvents: telemetry,
      });

      // 3. Rank according to dedicated Shorts recommendation engine
      const ranked = rankShorts(candidates, shortsProfile);
      setShorts(ranked);
    } catch (err: any) {
      console.warn('[ShortsScreen] Error loading shorts:', err);
      setError(err?.message || 'Could not load vertical Shorts.');
      setShorts([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAndRankShorts();
  }, [accountId]);

  if (isLoading) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-10 h-10 border-2 border-[#FF5F1F] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-xs font-medium text-[#A0A0A0]">Curating vertical editorial reel...</p>
      </div>
    );
  }

  if (shorts.length === 0) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center p-6 text-center">
        <Compass className="w-10 h-10 text-[#A0A0A0]/40 mb-3" />
        <h3 className="text-sm font-semibold text-[#F2F2F2] mb-1">No Shorts Found</h3>
        <p className="text-xs text-[#A0A0A0] max-w-xs mb-4">
          Could not load vertical video candidates.
        </p>
        <button
          onClick={fetchAndRankShorts}
          className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#222222] border border-[#333333] hover:border-[#FF5F1F] text-xs font-semibold text-[#F2F2F2] transition-all"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#FF5F1F]" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="w-full min-h-[calc(100vh-4rem)] md:py-4 px-2 sm:px-4">
      <ShortsPlayer
        shorts={shorts}
        onShowToast={onShowToast}
      />
    </div>
  );
};

