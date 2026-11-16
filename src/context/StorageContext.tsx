import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Video, WatchHistoryItem, LocalPlaylist } from '../types';
import { useAuth } from './AuthContext';

interface StorageContextType {
  history: WatchHistoryItem[];
  savedVideos: Video[];
  localPlaylists: LocalPlaylist[];
  likedVideoIds: Set<string>;
  dislikedVideoIds: Set<string>;
  addToHistory: (video: Video) => void;
  removeFromHistory: (videoId: string) => void;
  removeFromSaved: (videoId: string) => void;
  clearHistory: () => void;
  toggleSaveVideo: (video: Video) => boolean; // Returns true if now saved, false if unsaved
  isSaved: (videoId: string) => boolean;
  toggleLikeVideo: (video: Video) => { isLiked: boolean; isDisliked: boolean };
  toggleDislikeVideo: (video: Video) => { isLiked: boolean; isDisliked: boolean };
  isLiked: (videoId: string) => boolean;
  isDisliked: (videoId: string) => boolean;
  savePlaybackPosition: (videoId: string, seconds: number) => void;
  getPlaybackPosition: (videoId: string) => number;
  createPlaylist: (title: string, description?: string) => LocalPlaylist;
  deletePlaylist: (playlistId: string) => void;
  addVideoToPlaylist: (playlistId: string, video: Video) => boolean;
  removeVideoFromPlaylist: (playlistId: string, videoId: string) => void;
  reorderPlaylist: (playlistId: string, fromIndex: number, toIndex: number) => void;
}

const HISTORY_PREFIX = 'yume_watch_history_';
const SAVED_PREFIX = 'yume_saved_videos_';
const POSITIONS_PREFIX = 'yume_playback_positions_';
const PLAYLISTS_PREFIX = 'yume_playlists_';
const LIKED_PREFIX = 'yume_liked_videos_';
const DISLIKED_PREFIX = 'yume_disliked_videos_';

export function getLikedKey(accountId: string): string {
  return `${LIKED_PREFIX}${accountId}`;
}

export function getDislikedKey(accountId: string): string {
  return `${DISLIKED_PREFIX}${accountId}`;
}

export function getHistoryKey(accountId: string): string {
  return `${HISTORY_PREFIX}${accountId}`;
}

export function getSavedKey(accountId: string): string {
  return `${SAVED_PREFIX}${accountId}`;
}

export function getPositionsKey(accountId: string): string {
  return `${POSITIONS_PREFIX}${accountId}`;
}

export function getPlaylistsKey(accountId: string): string {
  return `${PLAYLISTS_PREFIX}${accountId}`;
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

  const [localPlaylists, setLocalPlaylists] = useState<LocalPlaylist[]>(() =>
    loadStoredArray<LocalPlaylist>(
      getPlaylistsKey(activeAccountId),
      activeAccountId === 'guest' ? 'yume_playlists' : undefined
    )
  );

  const [likedVideoIds, setLikedVideoIds] = useState<Set<string>>(() => {
    const list = loadStoredArray<string>(
      getLikedKey(activeAccountId),
      activeAccountId === 'guest' ? 'yume_liked_videos' : undefined
    );
    return new Set(list);
  });

  const [dislikedVideoIds, setDislikedVideoIds] = useState<Set<string>>(() => {
    const list = loadStoredArray<string>(
      getDislikedKey(activeAccountId),
      activeAccountId === 'guest' ? 'yume_disliked_videos' : undefined
    );
    return new Set(list);
  });

  const accountForDataRef = useRef<string>(activeAccountId);

  // Dynamically re-hydrate storage state whenever the active Google account switches
  useEffect(() => {
    if (accountForDataRef.current !== activeAccountId) {
      accountForDataRef.current = activeAccountId;
      const loadedHistory = loadStoredArray<WatchHistoryItem>(
        getHistoryKey(activeAccountId),
        activeAccountId === 'guest' ? 'yume_watch_history' : undefined
      );
      const loadedSaved = loadStoredArray<Video>(
        getSavedKey(activeAccountId),
        activeAccountId === 'guest' ? 'yume_saved_videos' : undefined
      );
      const loadedPositions = loadStoredObject<Record<string, number>>(
        getPositionsKey(activeAccountId),
        activeAccountId === 'guest' ? 'yume_playback_positions' : undefined
      );
      const loadedPlaylists = loadStoredArray<LocalPlaylist>(
        getPlaylistsKey(activeAccountId),
        activeAccountId === 'guest' ? 'yume_playlists' : undefined
      );
      const loadedLiked = loadStoredArray<string>(
        getLikedKey(activeAccountId),
        activeAccountId === 'guest' ? 'yume_liked_videos' : undefined
      );
      const loadedDisliked = loadStoredArray<string>(
        getDislikedKey(activeAccountId),
        activeAccountId === 'guest' ? 'yume_disliked_videos' : undefined
      );

      setHistory(loadedHistory);
      setSavedVideos(loadedSaved);
      setPositions(loadedPositions);
      setLocalPlaylists(loadedPlaylists);
      setLikedVideoIds(new Set(loadedLiked));
      setDislikedVideoIds(new Set(loadedDisliked));
    }
  }, [activeAccountId]);

  // Sync state to account-partitioned LocalStorage key ONLY when state belongs to activeAccountId
  useEffect(() => {
    if (accountForDataRef.current === activeAccountId) {
      try {
        localStorage.setItem(getHistoryKey(activeAccountId), JSON.stringify(history));
      } catch (e) {
        console.error('Failed to save history to localStorage', e);
      }
    }
  }, [history, activeAccountId]);

  useEffect(() => {
    if (accountForDataRef.current === activeAccountId) {
      try {
        localStorage.setItem(getSavedKey(activeAccountId), JSON.stringify(savedVideos));
      } catch (e) {
        console.error('Failed to save bookmarks to localStorage', e);
      }
    }
  }, [savedVideos, activeAccountId]);

  useEffect(() => {
    if (accountForDataRef.current === activeAccountId) {
      try {
        localStorage.setItem(getPositionsKey(activeAccountId), JSON.stringify(positions));
      } catch (e) {
        console.error('Failed to save playback positions', e);
      }
    }
  }, [positions, activeAccountId]);

  useEffect(() => {
    if (accountForDataRef.current === activeAccountId) {
      try {
        localStorage.setItem(getPlaylistsKey(activeAccountId), JSON.stringify(localPlaylists));
      } catch (e) {
        console.error('Failed to save playlists to localStorage', e);
      }
    }
  }, [localPlaylists, activeAccountId]);

  const addToHistory = (video: Video) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== video.id);
      const savedSec = positions[video.id] || 0;
      const newItem: WatchHistoryItem = {
        ...video,
        watchedAt: Date.now(),
        progress: savedSec,
      };
      const updated = [newItem, ...filtered].slice(0, 100);
      try {
        localStorage.setItem(getHistoryKey(activeAccountId), JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const removeFromHistory = (videoId: string) => {
    setHistory((prev) => {
      const updated = prev.filter((item) => item.id !== videoId);
      try {
        localStorage.setItem(getHistoryKey(activeAccountId), JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const removeFromSaved = (videoId: string) => {
    setSavedVideos((prev) => {
      const updated = prev.filter((v) => v.id !== videoId);
      try {
        localStorage.setItem(getSavedKey(activeAccountId), JSON.stringify(updated));
      } catch {}
      return updated;
    });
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
      let updated: Video[];
      if (exists) {
        nowSaved = false;
        updated = prev.filter((v) => v.id !== video.id);
      } else {
        nowSaved = true;
        updated = [video, ...prev];
      }
      try {
        localStorage.setItem(getSavedKey(activeAccountId), JSON.stringify(updated));
      } catch {}
      return updated;
    });
    return nowSaved;
  };

  const isSaved = (videoId: string): boolean => {
    return savedVideos.some((v) => v.id === videoId);
  };

  const isLiked = (videoId: string): boolean => {
    return likedVideoIds.has(videoId);
  };

  const isDisliked = (videoId: string): boolean => {
    return dislikedVideoIds.has(videoId);
  };

  const toggleLikeVideo = (video: Video): { isLiked: boolean; isDisliked: boolean } => {
    const videoId = video.id;
    let nextLiked = false;
    let nextDisliked = false;

    setLikedVideoIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) {
        next.delete(videoId);
        nextLiked = false;
      } else {
        next.add(videoId);
        nextLiked = true;
      }
      try {
        localStorage.setItem(getLikedKey(activeAccountId), JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });

    // If video was disliked, remove dislike
    setDislikedVideoIds((prev) => {
      if (prev.has(videoId)) {
        const next = new Set(prev);
        next.delete(videoId);
        nextDisliked = false;
        try {
          localStorage.setItem(getDislikedKey(activeAccountId), JSON.stringify(Array.from(next)));
        } catch {}
        return next;
      }
      nextDisliked = false;
      return prev;
    });

    return { isLiked: nextLiked, isDisliked: nextDisliked };
  };

  const toggleDislikeVideo = (video: Video): { isLiked: boolean; isDisliked: boolean } => {
    const videoId = video.id;
    let nextLiked = false;
    let nextDisliked = false;

    setDislikedVideoIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) {
        next.delete(videoId);
        nextDisliked = false;
      } else {
        next.add(videoId);
        nextDisliked = true;
      }
      try {
        localStorage.setItem(getDislikedKey(activeAccountId), JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });

    // If video was liked, remove like
    setLikedVideoIds((prev) => {
      if (prev.has(videoId)) {
        const next = new Set(prev);
        next.delete(videoId);
        nextLiked = false;
        try {
          localStorage.setItem(getLikedKey(activeAccountId), JSON.stringify(Array.from(next)));
        } catch {}
        return next;
      }
      nextLiked = false;
      return prev;
    });

    return { isLiked: nextLiked, isDisliked: nextDisliked };
  };

  const savePlaybackPosition = (videoId: string, seconds: number) => {
    if (!videoId || seconds < 0) return;
    const rounded = Math.floor(seconds);
    setPositions((prev) => {
      const updated = { ...prev, [videoId]: rounded };
      try {
        localStorage.setItem(getPositionsKey(activeAccountId), JSON.stringify(updated));
      } catch {}
      return updated;
    });

    // Update in history list as well
    setHistory((prev) => {
      const updated = prev.map((item) => (item.id === videoId ? { ...item, progress: rounded } : item));
      try {
        localStorage.setItem(getHistoryKey(activeAccountId), JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const getPlaybackPosition = (videoId: string): number => {
    return positions[videoId] || 0;
  };

  const createPlaylist = (title: string, description?: string): LocalPlaylist => {
    const newPlaylist: LocalPlaylist = {
      id: `pl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: title.trim() || 'Untitled Playlist',
      description: description?.trim() || '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      videoIds: [],
      videos: [],
    };
    setLocalPlaylists((prev) => {
      const updated = [newPlaylist, ...prev];
      try {
        localStorage.setItem(getPlaylistsKey(activeAccountId), JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to save playlist to localStorage', e);
      }
      return updated;
    });
    return newPlaylist;
  };

  const deletePlaylist = (playlistId: string): void => {
    setLocalPlaylists((prev) => {
      const updated = prev.filter((p) => p.id !== playlistId);
      try {
        localStorage.setItem(getPlaylistsKey(activeAccountId), JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to update playlists in localStorage', e);
      }
      return updated;
    });
  };

  const addVideoToPlaylist = (playlistId: string, video: Video): boolean => {
    let added = false;
    setLocalPlaylists((prev) => {
      const updated = prev.map((p) => {
        if (p.id !== playlistId) return p;
        if (p.videoIds.includes(video.id)) return p;
        added = true;
        return {
          ...p,
          updatedAt: Date.now(),
          videoIds: [...p.videoIds, video.id],
          videos: [...p.videos, video],
        };
      });
      if (added) {
        try {
          localStorage.setItem(getPlaylistsKey(activeAccountId), JSON.stringify(updated));
        } catch (e) {
          console.error('Failed to update playlist in localStorage', e);
        }
      }
      return updated;
    });
    return added;
  };

  const removeVideoFromPlaylist = (playlistId: string, videoId: string): void => {
    setLocalPlaylists((prev) => {
      const updated = prev.map((p) => {
        if (p.id !== playlistId) return p;
        return {
          ...p,
          updatedAt: Date.now(),
          videoIds: p.videoIds.filter((id) => id !== videoId),
          videos: p.videos.filter((v) => v.id !== videoId),
        };
      });
      try {
        localStorage.setItem(getPlaylistsKey(activeAccountId), JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to update playlist in localStorage', e);
      }
      return updated;
    });
  };

  const reorderPlaylist = (playlistId: string, fromIndex: number, toIndex: number): void => {
    setLocalPlaylists((prev) => {
      const updated = prev.map((p) => {
        if (p.id !== playlistId) return p;
        if (fromIndex < 0 || fromIndex >= p.videos.length || toIndex < 0 || toIndex >= p.videos.length) {
          return p;
        }
        const reorderedVideos = [...p.videos];
        const [movedVideo] = reorderedVideos.splice(fromIndex, 1);
        reorderedVideos.splice(toIndex, 0, movedVideo);

        return {
          ...p,
          updatedAt: Date.now(),
          videoIds: reorderedVideos.map((v) => v.id),
          videos: reorderedVideos,
        };
      });
      try {
        localStorage.setItem(getPlaylistsKey(activeAccountId), JSON.stringify(updated));
      } catch (e) {
        console.error('Failed to update playlist in localStorage', e);
      }
      return updated;
    });
  };

  return (
    <StorageContext.Provider
      value={{
        history,
        savedVideos,
        localPlaylists,
        likedVideoIds,
        dislikedVideoIds,
        addToHistory,
        removeFromHistory,
        removeFromSaved,
        clearHistory,
        toggleSaveVideo,
        isSaved,
        toggleLikeVideo,
        toggleDislikeVideo,
        isLiked,
        isDisliked,
        savePlaybackPosition,
        getPlaybackPosition,
        createPlaylist,
        deletePlaylist,
        addVideoToPlaylist,
        removeVideoFromPlaylist,
        reorderPlaylist,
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
