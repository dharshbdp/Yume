import React, { createContext, useContext, useState, useEffect } from 'react';
import { Video, WatchHistoryItem } from '../types';

interface StorageContextType {
  history: WatchHistoryItem[];
  savedVideos: Video[];
  addToHistory: (video: Video) => void;
  removeFromHistory: (videoId: string) => void;
  removeFromSaved: (videoId: string) => void;
  clearHistory: () => void;
  toggleSaveVideo: (video: Video) => boolean; // Returns true if now saved, false if unsaved
  isSaved: (videoId: string) => boolean;
}

const HISTORY_KEY = 'yume_watch_history';
const SAVED_KEY = 'yume_saved_videos';

const StorageContext = createContext<StorageContextType | undefined>(undefined);

export const StorageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [history, setHistory] = useState<WatchHistoryItem[]>(() => {
    try {
      const stored = localStorage.getItem(HISTORY_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [savedVideos, setSavedVideos] = useState<Video[]>(() => {
    try {
      const stored = localStorage.getItem(SAVED_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Sync history to LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (e) {
      console.error('Failed to save history to localStorage', e);
    }
  }, [history]);

  // Sync saved videos to LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(savedVideos));
    } catch (e) {
      console.error('Failed to save bookmarks to localStorage', e);
    }
  }, [savedVideos]);

  const addToHistory = (video: Video) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== video.id);
      const newItem: WatchHistoryItem = {
        ...video,
        watchedAt: Date.now(),
      };
      return [newItem, ...filtered].slice(0, 100);
    });
  };

  const removeFromHistory = (videoId: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== videoId));
  };

  const removeFromSaved = (videoId: string) => {
    setSavedVideos((prev) => prev.filter((v) => v.id !== videoId));
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch (e) {
      console.error(e);
    }
  };

  const toggleSaveVideo = (video: Video): boolean => {
    let nowSaved = false;
    setSavedVideos((prev) => {
      const exists = prev.some((v) => v.id === video.id);
      if (exists) {
        nowSaved = false;
        return prev.filter((v) => v.id !== video.id);
      } else {
        nowSaved = true;
        return [video, ...prev];
      }
    });
    return nowSaved;
  };

  const isSaved = (videoId: string): boolean => {
    return savedVideos.some((v) => v.id === videoId);
  };

  return (
    <StorageContext.Provider
      value={{
        history,
        savedVideos,
        addToHistory,
        removeFromHistory,
        removeFromSaved,
        clearHistory,
        toggleSaveVideo,
        isSaved,
      }}
    >
      {children}
    </StorageContext.Provider>
  );
};

export const useStorage = (): StorageContextType => {
  const context = useContext(StorageContext);
  if (!context) {
    throw new Error('useStorage must be used within a StorageProvider');
  }
  return context;
};
