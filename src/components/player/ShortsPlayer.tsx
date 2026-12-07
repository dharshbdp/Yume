import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Heart, 
  Bookmark, 
  Share2, 
  Volume2, 
  VolumeX, 
  ChevronUp, 
  ChevronDown, 
  Play, 
  Pause,
  ArrowLeft,
  Captions,
  CaptionsOff
} from 'lucide-react';
import { Video } from '../../types';
import { triggerHaptic } from '../../utils/haptics';
import {
  loadCaptionsPreference,
  saveCaptionsPreference,
  postIframeCaptionsCommand,
} from '../../utils/playerCaptions';
import { useAuth } from '../../context/AuthContext';
import { useStorage } from '../../context/StorageContext';
import { recordTelemetryEvent, recordBehaviouralEvent } from '../../engine/telemetry';
import { 
  loadShortsLiked, 
  toggleShortLike, 
  saveShortsHistory, 
  loadShortsHistory,
  ShortsWatchItem 
} from '../../engine/shortsProfiler';

interface ShortsPlayerProps {
  shorts: Video[];
  initialIndex?: number;
  onClose?: () => void;
  onShowToast: (message: string) => void;
}

export function getShortsDurationSeconds(video?: Video): number {
  if (!video) return 30;
  if (typeof video.durationSeconds === 'number' && video.durationSeconds > 0) {
    return video.durationSeconds;
  }
  if (video.duration) {
    const parts = video.duration.split(':').map((p) => parseInt(p, 10));
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  return 30;
}

export function calculateShortsCompletionThreshold(durationSec: number): number {
  if (durationSec <= 30) {
    return Math.max(8, Math.round(durationSec * 0.8));
  }
  if (durationSec <= 60) {
    return Math.round(durationSec * 0.75);
  }
  return Math.max(45, Math.round(durationSec * 0.7));
}

export const ShortsPlayer: React.FC<ShortsPlayerProps> = ({
  shorts,
  initialIndex = 0,
  onClose,
  onShowToast,
}) => {
  const { user } = useAuth();
  const accountId = user?.id || 'guest';
  const { isSaved, toggleSaveVideo } = useStorage();

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true); // Default muted so browser allows seamless 60fps autoplay
  const [captionsEnabled, setCaptionsEnabled] = useState<boolean>(() => loadCaptionsPreference());
  const [likedList, setLikedList] = useState<string[]>(() => loadShortsLiked(accountId));
  const [showPlayStateAnimation, setShowPlayStateAnimation] = useState<'play' | 'pause' | null>(null);

  const currentShort = shorts[currentIndex];
  const isCurrentLiked = currentShort ? likedList.includes(currentShort.id) : false;
  const isCurrentSaved = currentShort ? isSaved(currentShort.id) : false;

  const playerRef = useRef<any>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number>(0);
  const touchEndY = useRef<number>(0);
  const dwellSecondsRef = useRef<number>(0);
  const dwellTimerRef = useRef<any>(null);
  const hasCompletedRef = useRef<boolean>(false);
  const isNavigatingRef = useRef<boolean>(false);
  const lastTapRef = useRef<number>(0);
  const captionsEnabledRef = useRef<boolean>(captionsEnabled);

  useEffect(() => {
    captionsEnabledRef.current = captionsEnabled;
  }, [captionsEnabled]);

  useEffect(() => {
    if (!currentShort?.id) return;
    const t1 = setTimeout(() => {
      postIframeCaptionsCommand(iframeRef.current, captionsEnabledRef.current);
    }, 500);
    const t2 = setTimeout(() => {
      postIframeCaptionsCommand(iframeRef.current, captionsEnabledRef.current);
    }, 1300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [currentShort?.id]);

  // Sync liked list on account switch
  useEffect(() => {
    setLikedList(loadShortsLiked(accountId));
  }, [accountId]);

  const handleNext = useCallback(() => {
    if (currentIndex < shorts.length - 1) {
      triggerHaptic('selection');
      setCurrentIndex((prev) => prev + 1);
    } else {
      onShowToast('You have reached the end of the reel');
    }
  }, [currentIndex, shorts.length, onShowToast]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      triggerHaptic('selection');
      setCurrentIndex((prev) => prev - 1);
    }
  }, [currentIndex]);

  // Touch gesture listeners for vertical reels
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = () => {
    const deltaY = touchStartY.current - touchEndY.current;
    if (Math.abs(deltaY) > 55) {
      if (deltaY > 0) {
        handleNext(); // Swiped up -> next
      } else {
        handlePrev(); // Swiped down -> prev
      }
    }
    touchStartY.current = 0;
    touchEndY.current = 0;
  };

  // Wheel listener for desktop scrolling
  useEffect(() => {
    let wheelTimeout: any = null;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (wheelTimeout) return;
      if (Math.abs(e.deltaY) > 40) {
        wheelTimeout = setTimeout(() => {
          wheelTimeout = null;
        }, 600);
        if (e.deltaY > 0) {
          handleNext();
        } else {
          handlePrev();
        }
      }
    };

    const container = containerRef.current;
    if (container) {
      container.addEventListener('wheel', handleWheel, { passive: false });
    }
    return () => {
      if (container) {
        container.removeEventListener('wheel', handleWheel);
      }
      if (wheelTimeout) clearTimeout(wheelTimeout);
    };
  }, [handleNext, handlePrev]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'Escape') {
        onClose?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrev, onClose]);

  // Track dwell time and emit telemetry per short
  useEffect(() => {
    if (!currentShort) return;

    dwellSecondsRef.current = 0;
    hasCompletedRef.current = false;
    isNavigatingRef.current = false;

    const durationSec = getShortsDurationSeconds(currentShort);
    const completionThreshold = calculateShortsCompletionThreshold(durationSec);
    const replayThreshold = Math.max(completionThreshold + 12, Math.round(durationSec * 1.6));

    // Emit watch_start / VIDEO_PLAY
    recordTelemetryEvent(accountId, {
      eventType: 'watch_start',
      videoId: currentShort.id,
      channelId: currentShort.channelId,
      channelTitle: currentShort.channelTitle,
      surface: 'shorts',
      durationSeconds: durationSec,
    });
    recordBehaviouralEvent(accountId, {
      eventType: 'VIDEO_PLAY',
      videoId: currentShort.id,
      channelId: currentShort.channelId,
      channelTitle: currentShort.channelTitle,
      contentType: 'SHORT',
      sourceShelf: 'shorts_feed',
      duration: durationSec,
    });

    dwellTimerRef.current = setInterval(() => {
      // Suspend dwell tracking if browser tab or window is hidden
      if (typeof document !== 'undefined' && document.hidden) return;

      dwellSecondsRef.current += 1;
      const currentDwell = dwellSecondsRef.current;

      // Duration-aware completion threshold check
      if (currentDwell >= completionThreshold && !hasCompletedRef.current) {
        hasCompletedRef.current = true;
        const completionRate = Math.min(1.0, currentDwell / durationSec);
        recordTelemetryEvent(accountId, {
          eventType: 'watch_complete',
          videoId: currentShort.id,
          channelId: currentShort.channelId,
          channelTitle: currentShort.channelTitle,
          surface: 'shorts',
          dwellSeconds: currentDwell,
          durationSeconds: durationSec,
          completionRate,
        });
        recordBehaviouralEvent(accountId, {
          eventType: 'SHORTS_COMPLETED',
          videoId: currentShort.id,
          channelId: currentShort.channelId,
          channelTitle: currentShort.channelTitle,
          contentType: 'SHORT',
          sourceShelf: 'shorts_feed',
          watchedDuration: currentDwell,
          duration: durationSec,
          playbackPercentage: Math.min(100, Math.round((currentDwell / durationSec) * 100)),
        });
      }

      // Loop / Replay detection
      if (currentDwell === replayThreshold) {
        recordBehaviouralEvent(accountId, {
          eventType: 'SHORTS_REPLAYED',
          videoId: currentShort.id,
          channelId: currentShort.channelId,
          channelTitle: currentShort.channelTitle,
          contentType: 'SHORT',
          sourceShelf: 'shorts_feed',
          watchedDuration: currentDwell,
          duration: durationSec,
          metadata: { loopCount: Math.max(2, Math.floor(currentDwell / durationSec)) },
        });
      }
    }, 1000);

    return () => {
      if (dwellTimerRef.current) clearInterval(dwellTimerRef.current);
      const finalDwell = dwellSecondsRef.current;

      // Skip / Swipe away detection: Abandoned in <= 3 seconds or before 15% threshold
      if (finalDwell > 0 && finalDwell <= 3 && !hasCompletedRef.current) {
        recordTelemetryEvent(accountId, {
          eventType: 'skip',
          videoId: currentShort.id,
          channelId: currentShort.channelId,
          channelTitle: currentShort.channelTitle,
          surface: 'shorts',
          dwellSeconds: finalDwell,
        });
        recordBehaviouralEvent(accountId, {
          eventType: 'SHORTS_SWIPE_AWAY',
          videoId: currentShort.id,
          channelId: currentShort.channelId,
          channelTitle: currentShort.channelTitle,
          contentType: 'SHORT',
          sourceShelf: 'shorts_feed',
          watchedDuration: finalDwell,
          duration: durationSec,
        });
      }

      // Record to Shorts history
      const historyItem: ShortsWatchItem = {
        ...currentShort,
        watchedAt: Date.now(),
        dwellSeconds: finalDwell,
        loopCount: finalDwell >= completionThreshold ? Math.max(1, Math.floor(finalDwell / durationSec)) : 0,
      };
      const existing = loadShortsHistory(accountId);
      saveShortsHistory(accountId, [historyItem, ...existing.filter((h) => h.id !== currentShort.id)]);
    };
  }, [currentShort?.id, accountId]);

  const togglePlayPause = () => {
    triggerHaptic('light');
    const nextPlaying = !isPlaying;
    setIsPlaying(nextPlaying);
    setShowPlayStateAnimation(nextPlaying ? 'play' : 'pause');
    setTimeout(() => setShowPlayStateAnimation(null), 500);

    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func: nextPlaying ? 'playVideo' : 'pauseVideo',
          args: [],
        }),
        '*'
      );
    } catch {}
  };

  const toggleMute = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    triggerHaptic('light');
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func: nextMuted ? 'mute' : 'unMute',
          args: [],
        }),
        '*'
      );
    } catch {}
  };

  const toggleCaptions = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    triggerHaptic('light');
    const nextEnabled = !captionsEnabled;
    setCaptionsEnabled(nextEnabled);
    captionsEnabledRef.current = nextEnabled;
    saveCaptionsPreference(nextEnabled);
    postIframeCaptionsCommand(iframeRef.current, nextEnabled);
  };

  const handleVideoTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      // Double tap -> Like Short
      handleLike();
    } else {
      // Single tap -> Play / Pause
      togglePlayPause();
    }
    lastTapRef.current = now;
  };

  const handleLike = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!currentShort) return;
    triggerHaptic('medium');
    const nowLiked = toggleShortLike(accountId, currentShort.id);
    setLikedList(loadShortsLiked(accountId));
    if (nowLiked) {
      recordTelemetryEvent(accountId, {
        eventType: 'replay',
        videoId: currentShort.id,
        channelId: currentShort.channelId,
        channelTitle: currentShort.channelTitle,
        surface: 'shorts',
      });
      recordBehaviouralEvent(accountId, {
        eventType: 'VIDEO_LIKED',
        videoId: currentShort.id,
        channelId: currentShort.channelId,
        channelTitle: currentShort.channelTitle,
        contentType: 'SHORT',
        sourceShelf: 'shorts_feed',
      });
      onShowToast('Liked Short');
    } else {
      onShowToast('Removed from Liked Shorts');
    }
  };

  const handleSave = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentShort) return;
    triggerHaptic('light');
    const nowSaved = toggleSaveVideo(currentShort);
    if (nowSaved) {
      recordBehaviouralEvent(accountId, {
        eventType: 'VIDEO_SAVED',
        videoId: currentShort.id,
        channelId: currentShort.channelId,
        channelTitle: currentShort.channelTitle,
        contentType: 'SHORT',
        sourceShelf: 'shorts_feed',
      });
    }
    onShowToast(nowSaved ? 'Saved to Library' : 'Removed from Library');
  };

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentShort) return;
    triggerHaptic('light');
    recordBehaviouralEvent(accountId, {
      eventType: 'VIDEO_SHARED',
      videoId: currentShort.id,
      channelId: currentShort.channelId,
      channelTitle: currentShort.channelTitle,
      contentType: 'SHORT',
      sourceShelf: 'shorts_feed',
    });
    const url = `https://www.youtube.com/shorts/${currentShort.id}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        onShowToast('Short link copied to clipboard');
      }).catch(() => {
        onShowToast('Failed to copy link');
      });
    } else {
      onShowToast(url);
    }
  };

  if (!currentShort) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center p-6 text-[#A0A0A0]">
        <p className="text-sm">No vertical Shorts currently available.</p>
      </div>
    );
  }

  // Vertical 9:16 embed URL with mute to satisfy browser autoplay policies
  const originParam = typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';
  const embedUrl = `https://www.youtube.com/embed/${currentShort.id}?autoplay=1&mute=${isMuted ? '1' : '0'}&controls=0&cc_load_policy=0&loop=1&playlist=${currentShort.id}&playsinline=1&modestbranding=1&rel=0&iv_load_policy=3&enablejsapi=1&origin=${originParam}`;

  return (
    <div 
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="yume-shorts-shell relative w-full h-[calc(100dvh-9.5rem)] lg:h-[84dvh] min-h-[280px] max-w-sm sm:max-w-md mx-auto bg-black rounded-[22px] overflow-hidden shadow-2xl flex items-center justify-center select-none"
    >
      {/* 9:16 Video Container with Tap Listener */}
      <div 
        onClick={handleVideoTap}
        className="relative h-full max-w-full mx-auto aspect-[9/16] bg-[#111111] overflow-hidden cursor-pointer"
      >
        <iframe
          ref={iframeRef}
          key={currentShort.id}
          src={embedUrl}
          onLoad={() => postIframeCaptionsCommand(iframeRef.current, captionsEnabledRef.current)}
          title={currentShort.title}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="w-full h-full object-cover pointer-events-none border-0"
        />

        {/* Ambient Top & Bottom Vignette Gradient */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/80 pointer-events-none" />

        {/* Central Play/Pause Animation Feedback */}
        {showPlayStateAnimation && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30 animate-fade-in">
            <div className="p-4 rounded-full bg-black/60 backdrop-blur-md text-white">
              {showPlayStateAnimation === 'play' ? (
                <Play className="w-8 h-8 fill-white" />
              ) : (
                <Pause className="w-8 h-8 fill-white" />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Top Control Bar */}
      <div className="absolute top-3 sm:top-4 left-3 sm:left-4 right-3 sm:right-4 flex items-center justify-between z-30 pointer-events-auto">
        {onClose && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="p-2.5 rounded-full bg-black/60 backdrop-blur-md text-[#F2F2F2] hover:bg-black/90 transition-all active:scale-95"
            title="Close Shorts"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          {isMuted && (
            <button
              onClick={(e) => toggleMute(e)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/20 text-[#F2F2F2] text-xs font-semibold hover:border-[#FF5F1F] transition-all active:scale-95 shadow-lg"
            >
              <VolumeX className="w-3.5 h-3.5 text-[#FF5F1F]" />
              <span>Tap for sound</span>
            </button>
          )}
          <button
            onClick={(e) => toggleCaptions(e)}
            className={`p-2.5 rounded-full bg-black/60 backdrop-blur-md hover:bg-black/90 transition-all active:scale-95 ${
              captionsEnabled ? 'text-[#FF5F1F]' : 'text-[#F2F2F2]'
            }`}
            title={captionsEnabled ? 'Turn off captions' : 'Turn on captions'}
            aria-label={captionsEnabled ? 'Turn off captions' : 'Turn on captions'}
            aria-pressed={captionsEnabled}
          >
            {captionsEnabled ? (
              <Captions className="w-4 h-4 text-[#FF5F1F]" />
            ) : (
              <CaptionsOff className="w-4 h-4 text-[#F2F2F2]" />
            )}
          </button>
          <button
            onClick={(e) => toggleMute(e)}
            className="p-2.5 rounded-full bg-black/60 backdrop-blur-md text-[#F2F2F2] hover:bg-black/90 transition-all active:scale-95"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-[#F2F2F2]" />}
          </button>
        </div>
      </div>

      {/* Right Action Rail (compacts cleanly when landscape phone height is limited) */}
      <div className="absolute right-3 bottom-24 [@media(orientation:landscape)_and_(max-height:540px)]:bottom-3 flex flex-col items-center gap-4 [@media(orientation:landscape)_and_(max-height:540px)]:gap-2 z-30 pointer-events-auto">
        {/* Like Button */}
        <button
          onClick={handleLike}
          className="flex flex-col items-center gap-1 group"
          title="Like Short"
        >
          <div className={`p-3 [@media(orientation:landscape)_and_(max-height:540px)]:p-2 rounded-full backdrop-blur-md transition-all active:scale-90 ${
            isCurrentLiked 
              ? 'bg-[#FF5F1F] text-white shadow-lg' 
              : 'bg-black/60 text-[#F2F2F2] hover:bg-black/80'
          }`}>
            <Heart className={`w-5 h-5 ${isCurrentLiked ? 'fill-white stroke-white' : ''}`} />
          </div>
          <span className="text-[10px] font-semibold text-[#F2F2F2]">
            {isCurrentLiked ? 'Liked' : 'Like'}
          </span>
        </button>

        {/* Save to Library */}
        <button
          onClick={handleSave}
          className="flex flex-col items-center gap-1 group"
          title="Save to Library"
        >
          <div className={`p-3 [@media(orientation:landscape)_and_(max-height:540px)]:p-2 rounded-full backdrop-blur-md transition-all active:scale-90 ${
            isCurrentSaved 
              ? 'bg-[#FF5F1F] text-white shadow-lg' 
              : 'bg-black/60 text-[#F2F2F2] hover:bg-black/80'
          }`}>
            <Bookmark className={`w-5 h-5 ${isCurrentSaved ? 'fill-white stroke-white' : ''}`} />
          </div>
          <span className="text-[10px] font-semibold text-[#F2F2F2]">
            {isCurrentSaved ? 'Saved' : 'Save'}
          </span>
        </button>

        {/* Share Button */}
        <button
          onClick={handleShare}
          className="flex flex-col items-center gap-1 group"
          title="Share Short"
        >
          <div className="p-3 [@media(orientation:landscape)_and_(max-height:540px)]:p-2 rounded-full bg-black/60 backdrop-blur-md text-[#F2F2F2] hover:bg-black/80 transition-all active:scale-90">
            <Share2 className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-semibold text-[#F2F2F2]">Share</span>
        </button>

        {/* Vertical Reel Steppers (Desktop, Tablet & Landscape) */}
        <div className="hidden sm:flex flex-col items-center gap-1 pt-1">
          <button
            onClick={handlePrev}
            disabled={currentIndex === 0}
            className="p-2 rounded-full bg-black/50 text-[#F2F2F2] hover:bg-black/80 disabled:opacity-30 transition-all"
            title="Previous Short (Up Arrow)"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            onClick={handleNext}
            disabled={currentIndex === shorts.length - 1}
            className="p-2 rounded-full bg-black/50 text-[#F2F2F2] hover:bg-black/80 disabled:opacity-30 transition-all"
            title="Next Short (Down Arrow)"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Metadata Overlay */}
      <div className="absolute bottom-5 sm:bottom-6 left-4 right-16 [@media(orientation:landscape)_and_(max-height:540px)]:max-w-[180px] z-20 pointer-events-auto">
        {/* Channel Info */}
        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-full bg-[#FF5F1F]/20 border border-[#FF5F1F]/40 flex items-center justify-center text-[#FF5F1F] font-bold text-xs shrink-0">
            {currentShort.channelTitle.charAt(0)}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#F2F2F2] truncate">
              {currentShort.channelTitle}
            </p>
          </div>
        </div>

        {/* Title */}
        <h3 className="text-xs sm:text-sm font-medium text-[#F2F2F2] line-clamp-2 leading-snug drop-shadow-md">
          {currentShort.title}
        </h3>

        {/* Reel Indicator Bar */}
        <div className="flex items-center gap-1.5 mt-2 sm:mt-3">
          <span className="text-[10px] font-semibold text-[#FF5F1F] tracking-wider uppercase">
            Shorts {currentIndex + 1} of {shorts.length}
          </span>
        </div>
      </div>
    </div>
  );
};

