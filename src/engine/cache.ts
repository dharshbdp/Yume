import { RecommendationSections } from './types';

interface CachedPayload {
  timestamp: number;
  feed: RecommendationSections;
}

const CACHE_KEY_PREFIX = 'yume_rec_cache_v2_';
const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function getCacheKey(accountId?: string | null): string {
  const sanitized = (accountId && accountId.trim()) ? accountId.trim() : 'guest';
  return `${CACHE_KEY_PREFIX}${sanitized}`;
}

export function getCachedFeed(
  accountId?: string | null,
  ttlMs: number = DEFAULT_TTL_MS
): RecommendationSections | null {
  try {
    // Purge any legacy unversioned caches
    try {
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith('yume_rec_cache_') && !k.startsWith('yume_rec_cache_v2_')) {
          sessionStorage.removeItem(k);
        }
      }
    } catch {
      // Ignore storage inspection error
    }

    const key = getCacheKey(accountId);
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;

    const data: CachedPayload = JSON.parse(raw);
    const age = Date.now() - data.timestamp;

    if (age > ttlMs || !data.feed) {
      sessionStorage.removeItem(key);
      return null;
    }

    return data.feed;
  } catch (err) {
    console.warn('[RecCache] Read cache failed:', err);
    return null;
  }
}

export function setCachedFeed(
  accountId: string | null | undefined,
  feed: RecommendationSections
): void {
  try {
    const key = getCacheKey(accountId);
    const payload: CachedPayload = {
      timestamp: Date.now(),
      feed,
    };
    sessionStorage.setItem(key, JSON.stringify(payload));
  } catch (err) {
    console.warn('[RecCache] Write cache failed:', err);
  }
}

export function invalidateCachedFeed(accountId?: string | null): void {
  try {
    const key = getCacheKey(accountId);
    sessionStorage.removeItem(key);
  } catch (err) {
    console.warn('[RecCache] Invalidate cache failed:', err);
  }
}

export function clearAllRecommendationCaches(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(CACHE_KEY_PREFIX)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch (err) {
    console.warn('[RecCache] Clear all caches failed:', err);
  }
}

