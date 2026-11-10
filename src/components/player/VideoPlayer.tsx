import React, { useEffect, useRef, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';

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
  const { setIsPlaying, playerRef } = usePlayer();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const initPlayer = () => {
      if (!containerRef.current || !window.YT || !window.YT.Player) return;

      // Clean up previous instance
      if (playerInstanceRef.current) {
        try {
          playerInstanceRef.current.destroy();
        } catch (e) {
          console.warn('Error destroying player', e);
        }
      }

      const playerDivId = `yume-yt-player-${videoId}`;
      // Replace container contents with new target div
      if (containerRef.current) {
        containerRef.current.innerHTML = `<div id="${playerDivId}" class="w-full h-full"></div>`;
      }

      playerInstanceRef.current = new window.YT.Player(playerDivId, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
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
              event.target.playVideo();
            } catch (e) {
              console.warn('Autoplay error', e);
            }
          },
          onStateChange: (event: any) => {
            if (!isMounted) return;
            // 1: Playing, 2: Paused, 0: Ended
            if (event.data === 1) {
              setIsPlaying(true);
            } else if (event.data === 2) {
              setIsPlaying(false);
            } else if (event.data === 0) {
              setIsPlaying(false);
              if (onEnded) onEnded();
            }
          },
          onError: (event: any) => {
            console.warn('YouTube Player error code:', event.data);
          },
        },
      });
    };

    // Load YouTube IFrame API script if not present
    if (!window.YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      const firstScriptTag = document.getElementsByTagName('script')[0];
      firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);

      window.onYouTubeIframeAPIReady = () => {
        initPlayer();
      };
    } else {
      initPlayer();
    }

    return () => {
      isMounted = false;
      if (playerInstanceRef.current) {
        try {
          playerInstanceRef.current.destroy();
        } catch (e) {
          // ignore
        }
      }
    };
  }, [videoId]);

  return (
    <div className="relative w-full aspect-video bg-black overflow-hidden shadow-2xl">
      <div ref={containerRef} className="w-full h-full" />
      {!isReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#191919] animate-pulse">
          <div className="w-10 h-10 border-2 border-[#FF5F1F] border-t-transparent rounded-full animate-spin" />
        </div>
      )}
    </div>
  );
};
