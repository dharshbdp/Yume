import React, { useState, useEffect } from 'react';
import { Sparkles, RefreshCw, AlertCircle, Compass } from 'lucide-react';
import { Video } from '../../types';
import { searchVideos } from '../../api/youtube';
import { MOCK_VIDEOS } from '../../api/mockData';
import { ShortsPlayer } from '../player/ShortsPlayer';
import { useAuth } from '../../context/AuthContext';
import { loadTelemetryEvents } from '../../engine/telemetry';
import { buildShortsProfile } from '../../engine/shortsProfiler';
import { rankShorts } from '../../engine/shortsScorer';

interface ShortsScreenProps {
  onShowToast: (message: string) => void;
}

export const ShortsScreen: React.FC<ShortsScreenProps> = ({ onShowToast }) => {
  const { user } = useAuth();
  const accountId = user?.id || 'guest';

  const [shorts, setShorts] = useState<Video[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAndRankShorts = async () => {
    setIsLoading(true);
    setError(null);

    try {
      // 1. Fetch short candidates (< 4 min with duration: 'short')
      const res = await searchVideos('cinema design architecture documentary #shorts', {
        sortBy: 'relevance',
        type: 'video',
        duration: 'short',
      });

      let candidates = res.videos;
      if (!candidates || candidates.length === 0) {
        // Fallback: verified local candidate set
        candidates = MOCK_VIDEOS.map((v) => ({ ...v, contentKind: 'short' as const }));
      }

      // Mark all candidates with contentKind: 'short'
      const marked = candidates.map((c) => ({
        ...c,
        contentKind: 'short' as const,
      }));

      // 2. Build isolated Shorts profile
      const telemetry = loadTelemetryEvents(accountId);
      const shortsProfile = buildShortsProfile({
        accountId,
        telemetryEvents: telemetry,
      });

      // 3. Rank according to dedicated Shorts recommendation engine
      const ranked = rankShorts(marked, shortsProfile);
      setShorts(ranked);
    } catch (err: any) {
      console.warn('[ShortsScreen] Error loading shorts, using fallback:', err);
      const fallback = MOCK_VIDEOS.map((v) => ({ ...v, contentKind: 'short' as const }));
      setShorts(fallback);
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

