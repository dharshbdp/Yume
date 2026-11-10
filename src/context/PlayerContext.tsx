import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Video } from '../types';
import { useStorage } from './StorageContext';

interface PlayerContextType {
  currentVideo: Video | null;
  isPlaying: boolean;
  isPlayerOpen: boolean; // Full view / sheet
  playVideo: (video: Video) => void;
  minimizePlayer: () => void;
  expandPlayer: () => void;
  closePlayer: () => void;
  setIsPlaying: (playing: boolean) => void;
  playerRef: React.MutableRefObject<any>;
}

const PlayerContext = createContext<PlayerContextType | undefined>(undefined);

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentVideo, setCurrentVideo] = useState<Video | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isPlayerOpen, setIsPlayerOpen] = useState<boolean>(false);
  const playerRef = useRef<any>(null);

  const { addToHistory } = useStorage();

  const playVideo = (video: Video) => {
    setCurrentVideo(video);
    setIsPlayerOpen(true);
    setIsPlaying(true);
    addToHistory(video);
  };

  const minimizePlayer = () => {
    setIsPlayerOpen(false);
  };

  const expandPlayer = () => {
    if (currentVideo) {
      setIsPlayerOpen(true);
    }
  };

  const closePlayer = () => {
    setIsPlayerOpen(false);
    setIsPlaying(false);
    setCurrentVideo(null);
  };

  // Sync MediaSession for Android/Brave lock screen controls
  useEffect(() => {
    if ('mediaSession' in navigator && currentVideo) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentVideo.title,
        artist: currentVideo.channelTitle,
        album: 'Yume — Editorial YouTube',
        artwork: [
          {
            src: currentVideo.thumbnailUrl,
            sizes: '512x512',
            type: 'image/jpeg',
          },
        ],
      });

      navigator.mediaSession.setActionHandler('play', () => {
        setIsPlaying(true);
        if (playerRef.current && typeof playerRef.current.playVideo === 'function') {
          playerRef.current.playVideo();
        }
      });

      navigator.mediaSession.setActionHandler('pause', () => {
        setIsPlaying(false);
        if (playerRef.current && typeof playerRef.current.pauseVideo === 'function') {
          playerRef.current.pauseVideo();
        }
      });

      navigator.mediaSession.setActionHandler('seekbackward', () => {
        if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
          const current = playerRef.current.getCurrentTime();
          playerRef.current.seekTo(Math.max(0, current - 10), true);
        }
      });

      navigator.mediaSession.setActionHandler('seekforward', () => {
        if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
          const current = playerRef.current.getCurrentTime();
          playerRef.current.seekTo(current + 10, true);
        }
      });
    }
  }, [currentVideo]);

  return (
    <PlayerContext.Provider
      value={{
        currentVideo,
        isPlaying,
        isPlayerOpen,
        playVideo,
        minimizePlayer,
        expandPlayer,
        closePlayer,
        setIsPlaying,
        playerRef,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};

export const usePlayer = (): PlayerContextType => {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return context;
};

