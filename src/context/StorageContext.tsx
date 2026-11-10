import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Video, WatchHistoryItem } from '../types';
import { useAuth } from './AuthContext';

interface StorageContextType {
  history: WatchHistoryItem[];
  savedVideos: Video[];
  addToHistory: (video: Video) => void;
  removeFromHistory: (videoId: string) => void;
  removeFromSaved: (videoId: string) => void;
  clearHistory: () => void;
  toggleSaveVideo: (video: Video) => boolean; // Returns true if now saved, false if unsaved
  isSaved: (videoId: string) => boolean;
  savePlaybackPosition: (videoId: string, seconds: number) => void;
  getPlaybackPosition: (videoId: string) => number;
}

const HISTORY_PREFIX = 'yume_watch_history_';
const SAVED_PREFIX = 'yume_saved_videos_';
const POSITIONS_PREFIX = 'yume_playback_positions_';

export function getHistoryKey(accountId: string): string {
  return `${HISTORY_PREFIX}${accountId}`;
}

export function getSavedKey(accountId: string): string {
  return `${SAVED_PREFIX}${accountId}`;
}

export function getPositionsKey(accountId: string): string {
  return `${POSITIONS_PREFIX}${accountId}`;
}

function loadStoredArray<T>(key: string, legacyKey?: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
    if (legacyKey) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        localStorage.setItem(key, legacyRaw);
        return parsed;
      }
    }
    return [];
  } catch {
    return [];
  }
}

function loadStoredObject<T>(key: string, legacyKey?: string): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
    if (legacyKey) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        localStorage.setItem(key, legacyRaw);
        return parsed;
      }
    }
    return {} as T;
  } catch {
    return {} as T;
  }
}

const StorageContext = createContext<StorageContextType | undefined>(undefined);

export const StorageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Extract active Google Account ID safely if AuthContext is mounted
  let activeAccountId = 'guest';
  try {
    const auth = useAuth();
    if (auth && auth.user?.id) {
      activeAccountId = auth.user.id;
    }
  } catch {
    // Defaults safely to 'guest' in isolated tests or unmounted auth
  }

  const [history, setHistory] = useState<WatchHistoryItem[]>(() =>
    loadStoredArray<WatchHistoryItem>(
      getHistoryKey(activeAccountId),
      activeAccountId === 'guest' ? 'yume_watch_history' : undefined
    )
  );

  const [savedVideos, setSavedVideos] = useState<Video[]>(() =>
    loadStoredArray<Video>(
      getSavedKey(activeAccountId),
      activeAccountId === 'guest' ? 'yume_saved_videos' : undefined
    )
  );

  const [positions, setPositions] = useState<Record<string, number>>(() =>
    loadStoredObject<Record<string, number>>(
      getPositionsKey(activeAccountId),
      activeAccountId === 'guest' ? 'yume_playback_positions' : undefined
    )
  );

  const activeAccountRef = useRef<string>(activeAccountId);

  // Dynamically re-hydrate storage state whenever the active Google account switches
  useEffect(() => {
    if (activeAccountRef.current !== activeAccountId) {
      activeAccountRef.current = activeAccountId;
      setHistory(
        loadStoredArray<WatchHistoryItem>(
          getHistoryKey(activeAccountId),
          activeAccountId === 'guest' ? 'yume_watch_history' : undefined
        )
      );
      setSavedVideos(
        loadStoredArray<Video>(
          getSavedKey(activeAccountId),
          activeAccountId === 'guest' ? 'yume_saved_videos' : undefined
        )
      );
      setPositions(
        loadStoredObject<Record<string, number>>(
          getPositionsKey(activeAccountId),
          activeAccountId === 'guest' ? 'yume_playback_positions' : undefined
        )
      );
    }
  }, [activeAccountId]);

  // Sync history to account-partitioned LocalStorage key
  useEffect(() => {
    try {
      localStorage.setItem(getHistoryKey(activeAccountId), JSON.stringify(history));
    } catch (e) {
      console.error('Failed to save history to localStorage', e);
    }
  }, [history, activeAccountId]);

  // Sync saved videos to account-partitioned LocalStorage key
  useEffect(() => {
    try {
      localStorage.setItem(getSavedKey(activeAccountId), JSON.stringify(savedVideos));
    } catch (e) {
      console.error('Failed to save bookmarks to localStorage', e);
    }
  }, [savedVideos, activeAccountId]);

  // Sync positions to account-partitioned LocalStorage key
  useEffect(() => {
    try {
      localStorage.setItem(getPositionsKey(activeAccountId), JSON.stringify(positions));
    } catch (e) {
      console.error('Failed to save playback positions', e);
    }
  }, [positions, activeAccountId]);

  const addToHistory = (video: Video) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== video.id);
      const savedSec = positions[video.id] || 0;
      const newItem: WatchHistoryItem = {
        ...video,
        watchedAt: Date.now(),
        progress: savedSec,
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
    setPositions({});
    try {
      localStorage.removeItem(getHistoryKey(activeAccountId));
      localStorage.removeItem(getPositionsKey(activeAccountId));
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

  const savePlaybackPosition = (videoId: string, seconds: number) => {
    if (!videoId || seconds < 0) return;
    const rounded = Math.floor(seconds);
    setPositions((prev) => ({
      ...prev,
      [videoId]: rounded,
    }));

    // Update in history list as well
    setHistory((prev) =>
      prev.map((item) => (item.id === videoId ? { ...item, progress: rounded } : item))
    );
  };

  const getPlaybackPosition = (videoId: string): number => {
    return positions[videoId] || 0;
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
        savePlaybackPosition,
        getPlaybackPosition,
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
