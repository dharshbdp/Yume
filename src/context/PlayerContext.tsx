import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Video } from '../types';
import { useStorage } from './StorageContext';

interface PlayerContextType {
  currentVideo: Video | null;
  isPlaying: boolean;
  isPlayerOpen: boolean;
  currentTime: number;
  duration: number;
  playVideo: (video: Video, resumeAtSeconds?: number) => void;
  minimizePlayer: () => void;
  expandPlayer: () => void;
  closePlayer: () => void;
  setIsPlaying: (playing: boolean) => void;
  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  playerRef: React.MutableRefObject<any>;
  resumePosition: number;
}

const PlayerContext = createContext<PlayerContextType | undefined>(undefined);

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentVideo, setCurrentVideo] = useState<Video | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isPlayerOpen, setIsPlayerOpen] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [resumePosition, setResumePosition] = useState<number>(0);
  const playerRef = useRef<any>(null);

  const { addToHistory, getPlaybackPosition, savePlaybackPosition } = useStorage();

  const playVideo = (video: Video, resumeAtSeconds?: number) => {
    // If specific resume time provided, use it, otherwise check storage
    const targetSeconds = typeof resumeAtSeconds === 'number' 
      ? resumeAtSeconds 
      : getPlaybackPosition(video.id);

    setResumePosition(targetSeconds);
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
    // Save last known position before closing
    if (currentVideo && currentTime > 0) {
      savePlaybackPosition(currentVideo.id, currentTime);
    }
    setIsPlayerOpen(false);
    setIsPlaying(false);
    setCurrentVideo(null);
    setCurrentTime(0);
    setDuration(0);
    setResumePosition(0);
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

      try {
        navigator.mediaSession.setActionHandler('seekto', (details: any) => {
          if (typeof details.seekTime === 'number' && playerRef.current && typeof playerRef.current.seekTo === 'function') {
            playerRef.current.seekTo(details.seekTime, true);
          }
        });
      } catch {
        // seekto not supported in all engines
      }
    }
  }, [currentVideo]);

  // Synchronize playbackState with Android lock-screen and notification controls
  useEffect(() => {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    }
  }, [isPlaying]);

  return (
    <PlayerContext.Provider
      value={{
        currentVideo,
        isPlaying,
        isPlayerOpen,
        currentTime,
        duration,
        playVideo,
        minimizePlayer,
        expandPlayer,
        closePlayer,
        setIsPlaying,
        setCurrentTime,
        setDuration,
        playerRef,
        resumePosition,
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
