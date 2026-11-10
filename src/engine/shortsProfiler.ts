import { Video, Category } from '../types';
import { TelemetryEvent, computeExponentialDecay } from './telemetry';

export interface ShortsInterestProfile {
  accountId: string;
  categoryWeights: Record<string, number>;
  channelAffinity: Record<string, number>;
  watchedShortIds: Set<string>;
  likedShortIds: Set<string>;
  skippedShortIds: Set<string>;
  lastUpdated: number;
}

export interface ShortsWatchItem extends Video {
  watchedAt: number;
  dwellSeconds: number;
  loopCount?: number;
}

const SHORTS_HISTORY_PREFIX = 'yume_shorts_history_';
const SHORTS_LIKED_PREFIX = 'yume_shorts_liked_';

export function getShortsHistoryKey(accountId?: string | null): string {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  return `${SHORTS_HISTORY_PREFIX}${sanitized}`;
}

export function getShortsLikedKey(accountId?: string | null): string {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  return `${SHORTS_LIKED_PREFIX}${sanitized}`;
}

export function loadShortsHistory(accountId?: string | null): ShortsWatchItem[] {
  try {
    const key = getShortsHistoryKey(accountId);
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveShortsHistory(accountId: string | null | undefined, history: ShortsWatchItem[]): void {
  try {
    const key = getShortsHistoryKey(accountId);
    localStorage.setItem(key, JSON.stringify(history.slice(-150)));
  } catch {
    // ignore
  }
}

export function loadShortsLiked(accountId?: string | null): string[] {
  try {
    const key = getShortsLikedKey(accountId);
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function toggleShortLike(accountId: string | null | undefined, shortId: string): boolean {
  try {
    const key = getShortsLikedKey(accountId);
    const existing = loadShortsLiked(accountId);
    const idx = existing.indexOf(shortId);
    let updated: string[];
    let nowLiked: boolean;
    if (idx >= 0) {
      updated = existing.filter((id) => id !== shortId);
      nowLiked = false;
    } else {
      updated = [...existing, shortId];
      nowLiked = true;
    }
    localStorage.setItem(key, JSON.stringify(updated));
    return nowLiked;
  } catch {
    return false;
  }
}

/**
 * Builds an independent Shorts recommendation profile.
 * STRICT ISOLATION: Short-form interactions are strictly confined to this profile
 * and DO NOT pollute or influence the long-form interest profile.
 */
export function buildShortsProfile(params: {
  accountId?: string | null;
  history?: ShortsWatchItem[];
  likedIds?: string[];
  telemetryEvents?: TelemetryEvent[];
}): ShortsInterestProfile {
  const {
    accountId = 'guest',
    history = loadShortsHistory(accountId),
    likedIds = loadShortsLiked(accountId),
    telemetryEvents = [],
  } = params;

  const categoryWeights: Record<string, number> = {
    Design: 1.0,
    Cinema: 1.0,
    Architecture: 1.0,
    Technology: 1.0,
    Music: 1.0,
    Documentary: 1.0,
    Philosophy: 1.0,
    Photography: 1.0,
  };

  const channelAffinity: Record<string, number> = {};
  const watchedShortIds = new Set<string>();
  const likedShortIds = new Set<string>(likedIds);
  const skippedShortIds = new Set<string>();

  const now = Date.now();

  // 1. Analyze Shorts Watch History
  history.forEach((item, index) => {
    watchedShortIds.add(item.id);
    const decay = Math.max(0.2, 1.0 - (index * 0.05));

    if (item.channelId) {
      channelAffinity[item.channelId] = (channelAffinity[item.channelId] || 0) + (1.5 * decay);
    }

    // High dwell or loop rewards
    if (item.loopCount && item.loopCount > 1) {
      if (item.channelId) {
        channelAffinity[item.channelId] = (channelAffinity[item.channelId] || 0) + (2.0 * item.loopCount);
      }
    }
  });

  // 2. Liked Shorts (+3.0 per channel)
  for (const item of history) {
    if (likedShortIds.has(item.id) && item.channelId) {
      channelAffinity[item.channelId] = (channelAffinity[item.channelId] || 0) + 3.0;
    }
  }

  // 3. Shorts-specific Telemetry Processing (filtered strictly to surface === 'shorts')
  const shortsTelemetry = telemetryEvents.filter((e) => e.surface === 'shorts');
  for (const event of shortsTelemetry) {
    const decay = computeExponentialDecay(event.timestamp, 7, now);
    const chId = event.channelId;

    if (event.eventType === 'skip') {
      skippedShortIds.add(event.videoId);
      if (chId) {
        // Fast swipe skip penalizes channel affinity
        channelAffinity[chId] = (channelAffinity[chId] || 0) - (1.5 * decay);
      }
    } else if (event.eventType === 'watch_complete' || event.eventType === 'replay') {
      if (chId) {
        channelAffinity[chId] = (channelAffinity[chId] || 0) + (3.0 * decay);
      }
    }
  }

  return {
    accountId: accountId || 'guest',
    categoryWeights,
    channelAffinity,
    watchedShortIds,
    likedShortIds,
    skippedShortIds,
    lastUpdated: now,
  };
}

