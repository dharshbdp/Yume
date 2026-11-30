import React, { useEffect, useRef, useState, useCallback } from 'react';
import { 
  AlertCircle, 
  ExternalLink, 
  Play, 
  Pause, 
  SkipForward, 
  Volume2, 
  Volume1, 
  VolumeX, 
  Maximize, 
  Minimize, 
  Tv, 
  Gauge,
  Captions,
  CaptionsOff
} from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { useStorage } from '../../context/StorageContext';
import { useAuth } from '../../context/AuthContext';
import { recordTelemetryEvent, recordBehaviouralEvent } from '../../engine/telemetry';
import {
  loadCaptionsPreference,
  saveCaptionsPreference,
  applyIframeCaptions,
} from '../../utils/playerCaptions';

interface VideoPlayerProps {
  videoId: string;
  onEnded?: () => void;
  isTheaterMode?: boolean;
  onToggleTheater?: () => void;
  onNextVideo?: () => void;
}

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

function formatTime(sec: number): string {
  if (isNaN(sec) || sec < 0) return '0:00';
  const totalSec = Math.floor(sec);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const sStr = s < 10 ? `0${s}` : `${s}`;
  if (h > 0) {
    const mStr = m < 10 ? `0${m}` : `${m}`;
    return `${h}:${mStr}:${sStr}`;
  }
  return `${m}:${sStr}`;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ 
  videoId, 
  onEnded, 
  isTheaterMode = false, 
  onToggleTheater, 
  onNextVideo 
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const playerInstanceRef = useRef<any>(null);

  const { 
    currentVideo,
    isPlaying,
    setIsPlaying, 
    playerRef, 
    resumePosition, 
    currentTime,
    setCurrentTime, 
    duration,
    setDuration,
  } = usePlayer();

  const { savePlaybackPosition } = useStorage();
  const { user } = useAuth();
  const accountId = user?.id || 'guest';

  const [isReady, setIsReady] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Custom Controls State
  const [volume, setVolume] = useState<number>(100);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState<boolean>(false);
  const [captionsEnabled, setCaptionsEnabled] = useState<boolean>(() => loadCaptionsPreference());
  const [showControls, setShowControls] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPosPct, setHoverPosPct] = useState<number | null>(null);
  const [centerSplash, setCenterSplash] = useState<'play' | 'pause' | null>(null);

  const dwellSecondsRef = useRef(0);
  const hasStartedRef = useRef(false);
  const hasCompletedRef = useRef(false);
  const isPlayingRef = useRef(false);
  const wasPausedRef = useRef(false);
  const lastCurrentTimeRef = useRef(0);
  const lastProgressPctRef = useRef(0);
  const isSeekingRef = useRef(false);
  const isInitialAutoplayRef = useRef(true);
  const captionsEnabledRef = useRef(captionsEnabled);
  const controlsTimeoutRef = useRef<any>(null);

  useEffect(() => {
    captionsEnabledRef.current = captionsEnabled;
  }, [captionsEnabled]);

  // Sync fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === wrapperRef.current));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Controls auto-hide timer
  const handleUserActivity = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    if (isPlayingRef.current) {
      controlsTimeoutRef.current = setTimeout(() => {
        if (!isScrubbing && !showSpeedMenu) {
          setShowControls(false);
        }
      }, 2500);
    }
  }, [isScrubbing, showSpeedMenu]);

  const handleMouseLeave = useCallback(() => {
    if (isPlayingRef.current && !isScrubbing && !showSpeedMenu) {
      setShowControls(false);
    }
  }, [isScrubbing, showSpeedMenu]);

  useEffect(() => {
    if (!isPlaying) {
      setShowControls(true);
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    }
  }, [isPlaying]);

  // Player initialization & life cycle
  useEffect(() => {
    let isMounted = true;
    let timeInterval: any = null;
    const captionTimers: ReturnType<typeof setTimeout>[] = [];

    const enforceCaptionsPreference = (player: any) => {
      if (!isMounted || !player) return;
      applyIframeCaptions(player, captionsEnabledRef.current);
    };

    const scheduleCaptionsGuard = (player: any) => {
      if (captionsEnabledRef.current) {
        enforceCaptionsPreference(player);
        return;
      }
      enforceCaptionsPreference(player);
      // YouTube may apply cached account caption prefs shortly after playback starts
      captionTimers.push(setTimeout(() => enforceCaptionsPreference(player), 400));
      captionTimers.push(setTimeout(() => enforceCaptionsPreference(player), 1200));
    };

    setPlaybackError(null);
    setIsReady(false);
    dwellSecondsRef.current = 0;
    hasStartedRef.current = false;
    hasCompletedRef.current = false;
    isPlayingRef.current = false;
    wasPausedRef.current = false;
    lastCurrentTimeRef.current = 0;
    lastProgressPctRef.current = 0;
    isSeekingRef.current = false;

    const startTimeTracker = (player: any) => {
      if (timeInterval) clearInterval(timeInterval);
      timeInterval = setInterval(() => {
        if (!isMounted || !player) return;
        try {
          if (typeof player.getCurrentTime === 'function') {
            const current = player.getCurrentTime();
            const dur = player.getDuration ? player.getDuration() : 0;
            if (typeof current === 'number') {
              if (lastCurrentTimeRef.current > 0 && Math.abs(current - lastCurrentTimeRef.current) > 3) {
                isSeekingRef.current = true;
                setTimeout(() => { isSeekingRef.current = false; }, 800);
              }
              lastCurrentTimeRef.current = current;

              setCurrentTime(current);
              if (dur > 0) setDuration(dur);
              
              if (isPlayingRef.current && (typeof document === 'undefined' || !document.hidden)) {
                dwellSecondsRef.current += 1;
              }

              if (dur > 0 && !hasCompletedRef.current) {
                const completionRate = current / dur;
                const pct = Math.round(completionRate * 100);
                lastProgressPctRef.current = pct;

                if (completionRate >= 0.85) {
                  hasCompletedRef.current = true;
                  recordTelemetryEvent(accountId, {
                    eventType: 'watch_complete',
                    videoId,
                    channelId: currentVideo?.channelId,
                    channelTitle: currentVideo?.channelTitle,
                    surface: 'long_form',
                    dwellSeconds: dwellSecondsRef.current,
                    durationSeconds: dur,
                    progressSeconds: current,
                    completionRate,
                  });
                  recordBehaviouralEvent(accountId, {
                    eventType: 'VIDEO_COMPLETED',
                    videoId,
                    channelId: currentVideo?.channelId,
                    channelTitle: currentVideo?.channelTitle,
                    duration: dur,
                    watchedDuration: dwellSecondsRef.current,
                    playbackPercentage: Math.round(completionRate * 100),
                    contentType: 'REGULAR',
                    sourceShelf: 'player_active',
                  });
                }
              }

              if (dur > 0 && current > 2) {
                const pct = Math.round((current / dur) * 100);
                lastProgressPctRef.current = pct;
                recordBehaviouralEvent(accountId, {
                  eventType: 'VIDEO_PROGRESS',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  duration: dur,
                  watchedDuration: dwellSecondsRef.current,
                  playbackPercentage: pct,
                  contentType: 'REGULAR',
                  sourceShelf: 'player_active',
                });
              }

              if (current > 3) {
                savePlaybackPosition(videoId, current);
              }
            }
          }
        } catch {
          // ignore tracker errors
        }
      }, 500);
    };

    const initOrLoadPlayer = () => {
      if (!containerRef.current) return;

      if (
        playerInstanceRef.current && 
        typeof playerInstanceRef.current.loadVideoById === 'function'
      ) {
        try {
          playerInstanceRef.current.loadVideoById({
            videoId,
            startSeconds: resumePosition > 5 ? resumePosition : 0,
          });
          setIsReady(true);
          scheduleCaptionsGuard(playerInstanceRef.current);
          return;
        } catch (e) {
          console.warn('Could not reuse player, re-initializing', e);
        }
      }

      if (!window.YT || !window.YT.Player) return;

      const playerDivId = `yume-yt-player-${videoId}`;
      containerRef.current.innerHTML = `<div id="${playerDivId}" class="w-full h-full pointer-events-none"></div>`;

      playerInstanceRef.current = new window.YT.Player(playerDivId, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          start: resumePosition > 5 ? Math.floor(resumePosition) : 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          controls: 0, // Clean stream without YouTube iframe cut-off
          cc_load_policy: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: any) => {
            if (!isMounted) return;
            setIsReady(true);
            playerRef.current = event.target;
            try {
              if (resumePosition > 5 && typeof event.target.seekTo === 'function') {
                event.target.seekTo(resumePosition, true);
              }
              scheduleCaptionsGuard(event.target);
              event.target.playVideo();
              startTimeTracker(event.target);
            } catch (e) {
              console.warn('Autoplay error', e);
            }
          },
          onApiChange: (event: any) => {
            enforceCaptionsPreference(event.target);
          },
          onStateChange: (event: any) => {
            if (!isMounted) return;
            if (event.data === 1) {
              isPlayingRef.current = true;
              setIsPlaying(true);
              enforceCaptionsPreference(event.target);
              startTimeTracker(event.target);

              if (!hasStartedRef.current) {
                hasStartedRef.current = true;
                const isAutoplay = isInitialAutoplayRef.current;
                isInitialAutoplayRef.current = false;
                recordTelemetryEvent(accountId, {
                  eventType: 'watch_start',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  surface: 'long_form',
                });
                recordBehaviouralEvent(accountId, {
                  eventType: 'VIDEO_PLAY',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  contentType: 'REGULAR',
                  sourceShelf: 'player_active',
                  metadata: { isAutoplay },
                });
              } else if (wasPausedRef.current) {
                wasPausedRef.current = false;
                recordBehaviouralEvent(accountId, {
                  eventType: 'VIDEO_RESUME',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  contentType: 'REGULAR',
                  sourceShelf: 'player_active',
                });
              }
            } else if (event.data === 2) {
              isPlayingRef.current = false;
              setIsPlaying(false);
              wasPausedRef.current = true;
              recordBehaviouralEvent(accountId, {
                eventType: 'VIDEO_PAUSE',
                videoId,
                channelId: currentVideo?.channelId,
                channelTitle: currentVideo?.channelTitle,
                contentType: 'REGULAR',
                sourceShelf: 'player_active',
              });
              if (timeInterval) {
                clearInterval(timeInterval);
                timeInterval = null;
              }
              if (typeof event.target.getCurrentTime === 'function') {
                const current = event.target.getCurrentTime();
                savePlaybackPosition(videoId, current);
              }
            } else if (event.data === 0) {
              isPlayingRef.current = false;
              setIsPlaying(false);
              if (timeInterval) {
                clearInterval(timeInterval);
                timeInterval = null;
              }
              if (!hasCompletedRef.current) {
                hasCompletedRef.current = true;
                recordTelemetryEvent(accountId, {
                  eventType: 'watch_complete',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  surface: 'long_form',
                  dwellSeconds: dwellSecondsRef.current,
                  completionRate: 1.0,
                });
                recordBehaviouralEvent(accountId, {
                  eventType: 'VIDEO_COMPLETED',
                  videoId,
                  channelId: currentVideo?.channelId,
                  channelTitle: currentVideo?.channelTitle,
                  duration: duration || 0,
                  watchedDuration: dwellSecondsRef.current,
                  playbackPercentage: 100,
                  contentType: 'REGULAR',
                  sourceShelf: 'player_active',
                });
              }
              savePlaybackPosition(videoId, 0);
              if (onEnded) onEnded();
            }
          },
          onError: (event: any) => {
            if (!isMounted) return;
            console.warn('YouTube Player error code:', event.data);
            if (event.data === 101 || event.data === 150) {
              setPlaybackError('The owner of this video restricts playback on third-party sites.');
            } else if (event.data === 100) {
              setPlaybackError('This video is unavailable or has been removed.');
            } else {
              setPlaybackError('Playback error occurred on this stream.');
            }
          },
        },
      });
    };

    if (!window.YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      const firstScriptTag = document.getElementsByTagName('script')[0];
      firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);

      window.onYouTubeIframeAPIReady = () => {
        initOrLoadPlayer();
      };
    } else {
      initOrLoadPlayer();
    }

    return () => {
      isMounted = false;
      if (timeInterval) clearInterval(timeInterval);
      captionTimers.forEach(clearTimeout);

      if (
        hasStartedRef.current &&
        !hasCompletedRef.current &&
        !wasPausedRef.current &&
        lastProgressPctRef.current <= 15 &&
        dwellSecondsRef.current > 0 &&
        dwellSecondsRef.current <= 15
      ) {
        recordTelemetryEvent(accountId, {
          eventType: 'skip',
          videoId,
          channelId: currentVideo?.channelId,
          channelTitle: currentVideo?.channelTitle,
          surface: 'long_form',
          dwellSeconds: dwellSecondsRef.current,
        });
        recordBehaviouralEvent(accountId, {
          eventType: 'VIDEO_ABANDONED',
          videoId,
          channelId: currentVideo?.channelId,
          channelTitle: currentVideo?.channelTitle,
          watchedDuration: dwellSecondsRef.current,
          playbackPercentage: lastProgressPctRef.current,
          contentType: 'REGULAR',
          sourceShelf: 'player_active',
        });
      }
    };
  }, [videoId, resumePosition]);

  // Media Controls Actions
  const togglePlayPause = useCallback(() => {
    if (!playerRef.current) return;
    if (isPlaying) {
      playerRef.current.pauseVideo();
      setCenterSplash('pause');
    } else {
      playerRef.current.playVideo();
      setCenterSplash('play');
    }
    setTimeout(() => setCenterSplash(null), 500);
  }, [isPlaying, playerRef]);

  const toggleMute = useCallback(() => {
    if (!playerRef.current) return;
    if (isMuted) {
      playerRef.current.unMute();
      setIsMuted(false);
      if (volume === 0) {
        setVolume(50);
        playerRef.current.setVolume(50);
      }
    } else {
      playerRef.current.mute();
      setIsMuted(true);
    }
  }, [isMuted, volume, playerRef]);

  const handleVolumeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    setVolume(val);
    if (playerRef.current && typeof playerRef.current.setVolume === 'function') {
      playerRef.current.setVolume(val);
      if (val === 0) {
        playerRef.current.mute();
        setIsMuted(true);
      } else if (isMuted) {
        playerRef.current.unMute();
        setIsMuted(false);
      }
    }
  }, [isMuted, playerRef]);

  const toggleFullscreen = useCallback(() => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      wrapperRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  }, []);

  const handleSetRate = useCallback((rate: number) => {
    setPlaybackRate(rate);
    setShowSpeedMenu(false);
    if (playerRef.current && typeof playerRef.current.setPlaybackRate === 'function') {
      playerRef.current.setPlaybackRate(rate);
    }
  }, [playerRef]);

  const toggleCaptions = useCallback(() => {
    const nextEnabled = !captionsEnabled;
    setCaptionsEnabled(nextEnabled);
    captionsEnabledRef.current = nextEnabled;
    saveCaptionsPreference(nextEnabled);
    applyIframeCaptions(playerRef.current, nextEnabled);
    handleUserActivity();
  }, [captionsEnabled, playerRef, handleUserActivity]);

  // Scrubber Seeking Logic
  const seekFromMouseEvent = useCallback((e: React.MouseEvent<HTMLDivElement> | MouseEvent) => {
    if (!progressBarRef.current || duration <= 0) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const ratio = clickX / rect.width;
    const targetTime = ratio * duration;
    if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
      playerRef.current.seekTo(targetTime, true);
      setCurrentTime(targetTime);
    }
  }, [duration, playerRef, setCurrentTime]);

  const handleProgressMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressBarRef.current || duration <= 0) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const ratio = x / rect.width;
    setHoverPosPct(ratio * 100);
    setHoverTime(ratio * duration);
  };

  const handleProgressMouseLeave = () => {
    setHoverTime(null);
    setHoverPosPct(null);
  };

  const handleScrubberMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsScrubbing(true);
    seekFromMouseEvent(e);
  };

  useEffect(() => {
    if (!isScrubbing) return;
    const handleMouseMove = (e: MouseEvent) => {
      seekFromMouseEvent(e);
    };
    const handleMouseUp = () => {
      setIsScrubbing(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isScrubbing, seekFromMouseEvent]);

  // Keyboard Shortcuts (active when video player is visible)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
          const target = Math.max(0, currentTime - 10);
          playerRef.current.seekTo(target, true);
          setCurrentTime(target);
        }
      } else if (e.key === 'ArrowRight' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
          const target = Math.min(duration || Infinity, currentTime + 10);
          playerRef.current.seekTo(target, true);
          setCurrentTime(target);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const nextVol = Math.min(100, volume + 5);
        setVolume(nextVol);
        if (playerRef.current?.setVolume) {
          playerRef.current.setVolume(nextVol);
          if (isMuted) {
            playerRef.current.unMute();
            setIsMuted(false);
          }
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextVol = Math.max(0, volume - 5);
        setVolume(nextVol);
        if (playerRef.current?.setVolume) playerRef.current.setVolume(nextVol);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMute();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        onToggleTheater?.();
      } else if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleCaptions();
      } else if (e.key >= '0' && e.key <= '9' && duration > 0) {
        e.preventDefault();
        const pct = parseInt(e.key, 10) / 10;
        const target = duration * pct;
        if (playerRef.current?.seekTo) {
          playerRef.current.seekTo(target, true);
          setCurrentTime(target);
        }
      } else if (e.shiftKey && (e.key === 'N' || e.key === 'n')) {
        e.preventDefault();
        onNextVideo?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlayPause, currentTime, duration, volume, isMuted, toggleMute, toggleFullscreen, toggleCaptions, onToggleTheater, onNextVideo, playerRef, setCurrentTime]);

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div 
      ref={wrapperRef}
      onMouseMove={handleUserActivity}
      onMouseLeave={handleMouseLeave}
      className={`relative w-full h-full bg-black overflow-hidden select-none group shadow-2xl ${
        !showControls && isPlaying ? 'cursor-none' : 'cursor-default'
      }`}
    >
      {/* 1. Underlying YouTube Video Stream */}
      <div 
        ref={containerRef} 
        className="w-full h-full" 
        style={{ pointerEvents: 'none' }}
      />

      {/* 2. Transparent Click Shield for Instant Play/Pause and Double-Click Fullscreen */}
      <div 
        onClick={togglePlayPause}
        onDoubleClick={toggleFullscreen}
        className="absolute inset-0 z-10 cursor-pointer"
        aria-label="Toggle Playback / Double Click Fullscreen"
      />

      {/* 3. Center Animated Play/Pause Splash Feedback */}
      {centerSplash && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none animate-ping">
          <div className="w-16 h-16 rounded-full bg-black/70 backdrop-blur-md border border-white/20 flex items-center justify-center text-[#FF5F1F]">
            {centerSplash === 'play' ? (
              <Play className="w-8 h-8 fill-current ml-1" />
            ) : (
              <Pause className="w-8 h-8 fill-current" />
            )}
          </div>
        </div>
      )}

      {/* 4. Loading Spinner */}
      {!isReady && !playbackError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#191919] animate-pulse z-20">
          <div className="w-10 h-10 border-2 border-[#FF5F1F] border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* 5. Playback Error Dialog */}
      {playbackError && (
        <div className="absolute inset-0 bg-[#191919]/95 flex flex-col items-center justify-center p-6 text-center z-30">
          <AlertCircle className="w-8 h-8 text-[#FF5F1F] mb-2" />
          <p className="text-xs text-[#F2F2F2] font-medium max-w-xs mb-3">
            {playbackError}
          </p>
          <a
            href={`https://www.youtube.com/watch?v=${videoId}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#222222] border border-[#333333] hover:border-[#FF5F1F] text-xs font-semibold text-[#F2F2F2] rounded-xl transition-all"
          >
            <span>Watch on YouTube</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#FF5F1F]" />
          </a>
        </div>
      )}

      {/* 6. Comprehensive Media Controls Bar (Replicating YouTube desktop controls) */}
      <div 
        className={`absolute inset-x-0 bottom-0 z-20 transition-opacity duration-300 ease-out bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-8 pb-1.5 px-3 sm:px-4 ${
          showControls ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Scrubber / Progress Bar */}
        <div 
          ref={progressBarRef}
          onMouseDown={handleScrubberMouseDown}
          onMouseMove={handleProgressMouseMove}
          onMouseLeave={handleProgressMouseLeave}
          className="group/scrubber relative w-full h-3 flex items-center cursor-pointer py-1"
        >
          {/* Hover timestamp tooltip */}
          {hoverTime !== null && hoverPosPct !== null && (
            <div 
              className="absolute -top-6 px-1.5 py-0.5 bg-[#191919]/95 border border-[#333333] rounded text-[10px] font-mono text-white shadow-xl pointer-events-none -translate-x-1/2"
              style={{ left: `${hoverPosPct}%` }}
            >
              {formatTime(hoverTime)}
            </div>
          )}

          {/* Background rail */}
          <div className="w-full h-1 group-hover/scrubber:h-1.5 bg-white/20 rounded-full transition-all relative overflow-hidden">
            {/* Played progress */}
            <div 
              className="absolute left-0 top-0 bottom-0 bg-[#FF5F1F] rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Scrubber thumb */}
          <div 
            className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 bg-[#FF5F1F] rounded-full shadow-md scale-0 group-hover/scrubber:scale-100 transition-transform -ml-1.5 pointer-events-none"
            style={{ left: `${progressPct}%` }}
          />
        </div>

        {/* Control Buttons Row */}
        <div className="flex items-center justify-between mt-1 text-white">
          {/* Left Controls: Play/Pause, Next, Volume, Time */}
          <div className="flex items-center gap-1 sm:gap-2">
            {/* Play/Pause */}
            <button 
              type="button"
              onClick={togglePlayPause}
              className="p-1.5 hover:text-[#FF5F1F] transition-colors rounded-lg active:scale-90"
              title={isPlaying ? 'Pause (k / Space)' : 'Play (k / Space)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            {/* Next Video */}
            {onNextVideo && (
              <button 
                type="button"
                onClick={onNextVideo}
                className="p-1.5 hover:text-[#FF5F1F] transition-colors rounded-lg active:scale-90"
                title="Next video (Shift+N)"
                aria-label="Next video"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
            )}

            {/* Volume + Expandable Slider */}
            <div className="group/vol flex items-center">
              <button 
                type="button"
                onClick={toggleMute}
                className="p-1.5 hover:text-[#FF5F1F] transition-colors rounded-lg active:scale-90"
                title={isMuted ? 'Unmute (m)' : 'Mute (m)'}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-5 h-5 text-[#FF5F1F]" />
                ) : volume < 50 ? (
                  <Volume1 className="w-5 h-5" />
                ) : (
                  <Volume2 className="w-5 h-5" />
                )}
              </button>

              <div className="w-0 group-hover/vol:w-16 sm:group-hover/vol:w-20 overflow-hidden transition-all duration-200 flex items-center ml-1">
                <input 
                  type="range"
                  min="0"
                  max="100"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-16 sm:w-20 h-1 bg-white/30 rounded-lg appearance-none accent-[#FF5F1F] cursor-pointer"
                  title={`Volume ${volume}%`}
                />
              </div>
            </div>

            {/* Time Counter: 0:02 / 23:57 */}
            <span className="text-[11px] sm:text-xs font-mono text-white/90 ml-1.5 select-none font-medium">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          {/* Right Controls: Captions, Speed, Theater, Fullscreen */}
          <div className="flex items-center gap-1 sm:gap-1.5 relative">
            {/* Captions On/Off Toggle */}
            <button
              type="button"
              onClick={toggleCaptions}
              className={`relative p-1.5 rounded-lg transition-colors active:scale-90 ${
                captionsEnabled
                  ? 'text-[#FF5F1F] bg-[#292929]'
                  : 'text-white/85 hover:text-[#FF5F1F]'
              }`}
              title={captionsEnabled ? 'Subtitles/closed captions (c) — On' : 'Subtitles/closed captions (c) — Off'}
              aria-label={captionsEnabled ? 'Turn off captions' : 'Turn on captions'}
              aria-pressed={captionsEnabled}
            >
              {captionsEnabled ? (
                <Captions className="w-5 h-5" />
              ) : (
                <CaptionsOff className="w-5 h-5" />
              )}
              {captionsEnabled && (
                <span className="absolute bottom-0.5 left-1.5 right-1.5 h-0.5 rounded-full bg-[#FF5F1F]" />
              )}
            </button>

            {/* Speed Selector */}
            <div className="relative">
              <button 
                type="button"
                onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                className="px-2 py-1 text-xs font-medium hover:text-[#FF5F1F] rounded-lg transition-colors flex items-center gap-1"
                title="Playback speed"
              >
                <Gauge className="w-4 h-4" />
                <span>{playbackRate}x</span>
              </button>

              {showSpeedMenu && (
                <div className="absolute bottom-full mb-2 right-0 bg-[#1c1c1c] border border-[#333333] rounded-xl py-1 px-1 shadow-2xl z-30 min-w-[80px] animate-fade-in">
                  {PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleSetRate(rate)}
                      className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        playbackRate === rate
                          ? 'bg-[#FF5F1F] text-white font-semibold'
                          : 'text-[#A0A0A0] hover:text-[#F2F2F2] hover:bg-[#292929]'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Theater Mode Toggle */}
            {onToggleTheater && (
              <button 
                type="button"
                onClick={onToggleTheater}
                className={`p-1.5 rounded-lg transition-colors ${
                  isTheaterMode 
                    ? 'text-[#FF5F1F] bg-[#292929]' 
                    : 'text-white hover:text-[#FF5F1F]'
                }`}
                title="Theater mode (t)"
                aria-label="Theater mode"
              >
                <Tv className="w-5 h-5" />
              </button>
            )}

            {/* Fullscreen Toggle */}
            <button 
              type="button"
              onClick={toggleFullscreen}
              className="p-1.5 hover:text-[#FF5F1F] transition-colors rounded-lg active:scale-90"
              title={isFullscreen ? 'Exit fullscreen (f)' : 'Fullscreen (f)'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? (
                <Minimize className="w-5 h-5" />
              ) : (
                <Maximize className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
