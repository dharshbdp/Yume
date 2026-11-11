import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { useStorage } from '../../context/StorageContext';
import { useAuth } from '../../context/AuthContext';
import { recordTelemetryEvent, recordBehaviouralEvent } from '../../engine/telemetry';

interface VideoPlayerProps {
  videoId: string;
  onEnded?: () => void;
}

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ videoId, onEnded }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerInstanceRef = useRef<any>(null);
  const { 
    currentVideo,
    setIsPlaying, 
    playerRef, 
    resumePosition, 
    setCurrentTime, 
    setDuration,
    duration,
  } = usePlayer();
  const { savePlaybackPosition } = useStorage();
  const { user } = useAuth();
  const accountId = user?.id || 'guest';

  const [isReady, setIsReady] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const dwellSecondsRef = useRef(0);
  const hasStartedRef = useRef(false);
  const hasCompletedRef = useRef(false);
  const isPlayingRef = useRef(false);
  const wasPausedRef = useRef(false);
  const lastCurrentTimeRef = useRef(0);
  const lastProgressPctRef = useRef(0);
  const isSeekingRef = useRef(false);
  const isInitialAutoplayRef = useRef(true);

  useEffect(() => {
    let isMounted = true;
    let timeInterval: any = null;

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
              // Detect seeking jump (> 3 seconds difference from expected increment)
              if (lastCurrentTimeRef.current > 0 && Math.abs(current - lastCurrentTimeRef.current) > 3) {
                isSeekingRef.current = true;
                setTimeout(() => { isSeekingRef.current = false; }, 800);
              }
              lastCurrentTimeRef.current = current;

              setCurrentTime(current);
              if (dur > 0) setDuration(dur);
              
              // Only increment dwell time when actively playing AND tab is visible
              if (isPlayingRef.current && (typeof document === 'undefined' || !document.hidden)) {
                dwellSecondsRef.current += 1;
              }

              // Check completion (> 85%)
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

              // Record throttled progress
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

              // Save periodically every ~2 seconds
              if (current > 3) {
                savePlaybackPosition(videoId, current);
              }
            }
          }
        } catch {
          // ignore tracker errors
        }
      }, 1000);
    };

    const initOrLoadPlayer = () => {
      if (!containerRef.current) return;

      // If player instance already exists and is active, load video directly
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
          return;
        } catch (e) {
          console.warn('Could not reuse player, re-initializing', e);
        }
      }

      // Re-create player
      if (!window.YT || !window.YT.Player) return;

      const playerDivId = `yume-yt-player-${videoId}`;
      containerRef.current.innerHTML = `<div id="${playerDivId}" class="w-full h-full"></div>`;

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
          controls: 1,
          fs: 1,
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
              event.target.playVideo();
              startTimeTracker(event.target);
            } catch (e) {
              console.warn('Autoplay error', e);
            }
          },
          onStateChange: (event: any) => {
            if (!isMounted) return;
            // 1: Playing, 2: Paused, 0: Ended
            if (event.data === 1) {
              isPlayingRef.current = true;
              setIsPlaying(true);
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
              // Video ended, reset position to start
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

      // Skip/Abandonment detection:
      // Triggered only if video was started, never reached completion,
      // was NOT intentionally paused, progress percentage was <= 15%,
      // and dwell was <= 15 seconds.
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

  return (
    <div className="relative w-full aspect-video bg-black overflow-hidden shadow-2xl">
      <div ref={containerRef} className="w-full h-full" />
      
      {!isReady && !playbackError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#191919] animate-pulse">
          <div className="w-10 h-10 border-2 border-[#FF5F1F] border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {playbackError && (
        <div className="absolute inset-0 bg-[#191919]/95 flex flex-col items-center justify-center p-6 text-center z-10">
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
    </div>
  );
};
