import { Category } from '../types';

export type BehaviouralEventType =
  | 'VIDEO_IMPRESSION'
  | 'VIDEO_CLICK'
  | 'VIDEO_PLAY'
  | 'VIDEO_PAUSE'
  | 'VIDEO_RESUME'
  | 'VIDEO_PROGRESS'
  | 'VIDEO_COMPLETED'
  | 'VIDEO_ABANDONED'
  | 'VIDEO_REPLAYED'
  | 'VIDEO_LIKED'
  | 'VIDEO_DISLIKED'
  | 'VIDEO_SAVED'
  | 'VIDEO_SHARED'
  | 'CHANNEL_VISITED'
  | 'SEARCH_PERFORMED'
  | 'SHORTS_SWIPE_AWAY'
  | 'SHORTS_COMPLETED'
  | 'SHORTS_REPLAYED';

export interface BehaviouralEvent {
  eventId: string;
  accountId: string; // 'guest' or authenticated Google user ID
  sessionId: string; // Persistent per tab/browser session
  timestamp: number; // Unix epoch ms
  eventType: BehaviouralEventType;
  videoId?: string;
  channelId?: string;
  channelTitle?: string;
  category?: Category;
  duration?: number; // Total video length in seconds
  watchedDuration?: number; // Actual seconds watched
  playbackPercentage?: number; // 0.0 to 100.0
  contentType?: 'SHORT' | 'REGULAR' | 'UNKNOWN';
  sourceShelf?: string; // 'for_you' | 'subscriptions' | 'discover_new' | 'continue_watching' | 'explore_topics' | 'search' | 'shorts_feed' | 'library' | 'channel' | 'related'
  metadata?: Record<string, any>;
}

export type BehaviouralEventInput = Omit<BehaviouralEvent, 'eventId' | 'timestamp' | 'sessionId' | 'accountId'> & {
  accountId?: string | null;
  sessionId?: string;
  timestamp?: number;
};

const BEHAVIOURAL_STORAGE_PREFIX = 'yume_behavioural_events_';
const LEGACY_TELEMETRY_PREFIX = 'yume_telemetry_';
const MAX_BUFFERED_EVENTS = 500;

// In-memory fallback session ID for SSR or test environments
let inMemorySessionId: string | null = null;

/**
 * Retrieves or initializes a unique session ID for the active browser session.
 * Guarantees privacy: random UUIDv4-like token without personal identity.
 */
export function getActiveSessionId(): string {
  if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
    try {
      let sid = sessionStorage.getItem('yume_active_session_id');
      if (!sid || !sid.trim()) {
        sid = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
        sessionStorage.setItem('yume_active_session_id', sid);
      }
      return sid;
    } catch {
      // Restricted storage context
    }
  }

  if (!inMemorySessionId) {
    inMemorySessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
  }
  return inMemorySessionId;
}

export function resetActiveSessionId(): string {
  const newSid = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
  if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem('yume_active_session_id', newSid);
    } catch {
      // ignore
    }
  }
  inMemorySessionId = newSid;
  return newSid;
}

export function getBehaviouralStorageKey(accountId?: string | null): string {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  return `${BEHAVIOURAL_STORAGE_PREFIX}${sanitized}`;
}

// In-memory deduplication and throttle cache
interface ThrottleRecord {
  lastTimestamp: number;
  lastProgress?: number;
}
const recentEventThrottles = new Map<string, ThrottleRecord>();

/**
 * Checks whether an incoming event is a redundant duplicate or high-frequency spam.
 * Prevents:
 * 1. Duplicate impressions within 5 seconds for the same video & shelf.
 * 2. Repeated progress events within 5 seconds or < 10% progress increment.
 * 3. Duplicate click/pause events within 1 second.
 */
export function isRedundantEvent(
  eventType: BehaviouralEventType,
  videoId?: string,
  sourceShelf?: string,
  progressPercentage?: number
): boolean {
  if (!videoId) return false;

  const key = `${eventType}_${videoId}_${sourceShelf || 'default'}`;
  const now = Date.now();
  const existing = recentEventThrottles.get(key);

  if (!existing) {
    recentEventThrottles.set(key, { lastTimestamp: now, lastProgress: progressPercentage });
    return false;
  }

  const elapsed = now - existing.lastTimestamp;

  if (eventType === 'VIDEO_IMPRESSION' && elapsed < 5000) {
    return true; // Duplicate impression within 5s
  }

  if (eventType === 'VIDEO_PROGRESS') {
    const lastP = existing.lastProgress || 0;
    const currentP = progressPercentage || 0;
    // Suppress if less than 5 seconds AND progress advanced by less than 10%
    if (elapsed < 5000 && Math.abs(currentP - lastP) < 10) {
      return true;
    }
    recentEventThrottles.set(key, { lastTimestamp: now, lastProgress: currentP });
    return false;
  }

  if ((eventType === 'VIDEO_CLICK' || eventType === 'VIDEO_PAUSE' || eventType === 'VIDEO_RESUME') && elapsed < 1000) {
    return true; // Throttled UI double-tap
  }

  recentEventThrottles.set(key, { lastTimestamp: now, lastProgress: progressPercentage });
  return false;
}

/**
 * Loads all behavioural events for an account.
 * Automatically migrates legacy telemetry records if present.
 */
export function loadBehaviouralEvents(accountId?: string | null): BehaviouralEvent[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return [];
  }

  try {
    const key = getBehaviouralStorageKey(accountId);
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }

    // Fallback: Check and migrate legacy telemetry events
    const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
    const legacyKey = `${LEGACY_TELEMETRY_PREFIX}${sanitized}`;
    const legacyRaw = localStorage.getItem(legacyKey);
    if (legacyRaw) {
      const legacyEvents = JSON.parse(legacyRaw);
      if (Array.isArray(legacyEvents) && legacyEvents.length > 0) {
        const migrated: BehaviouralEvent[] = legacyEvents.map((le: any) => ({
          eventId: le.id || `mig_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          accountId: sanitized,
          sessionId: getActiveSessionId(),
          timestamp: le.timestamp || Date.now(),
          eventType: mapLegacyEventType(le.eventType),
          videoId: le.videoId,
          channelId: le.channelId,
          channelTitle: le.channelTitle,
          category: le.category,
          duration: le.durationSeconds,
          watchedDuration: le.dwellSeconds || le.progressSeconds,
          playbackPercentage: typeof le.completionRate === 'number' ? Math.round(le.completionRate * 100) : undefined,
          contentType: le.surface === 'shorts' ? 'SHORT' : 'REGULAR',
          sourceShelf: 'legacy_import',
        }));

        saveBehaviouralEvents(sanitized, migrated);
        return migrated;
      }
    }

    return [];
  } catch (err) {
    console.warn('[BehaviouralEvents] Error loading events:', err);
    return [];
  }
}

export function saveBehaviouralEvents(
  accountId: string | null | undefined,
  events: BehaviouralEvent[]
): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }

  try {
    const key = getBehaviouralStorageKey(accountId);
    const bounded = events.slice(-MAX_BUFFERED_EVENTS);
    localStorage.setItem(key, JSON.stringify(bounded));
  } catch (err) {
    console.warn('[BehaviouralEvents] Failed to persist events:', err);
  }
}

/**
 * Records a unified behavioural event with account isolation and spam throttling.
 */
export function recordBehaviouralEvent(
  accountId: string | null | undefined,
  eventInput: BehaviouralEventInput
): BehaviouralEvent | null {
  const sanitizedAccount = accountId && accountId.trim() ? accountId.trim() : 'guest';
  const effectiveSessionId = eventInput.sessionId || getActiveSessionId();
  const effectiveTimestamp = eventInput.timestamp || Date.now();

  // Deduplicate and throttle
  if (
    isRedundantEvent(
      eventInput.eventType,
      eventInput.videoId,
      eventInput.sourceShelf,
      eventInput.playbackPercentage
    )
  ) {
    return null;
  }

  const event: BehaviouralEvent = {
    ...eventInput,
    eventId: `beh_${effectiveTimestamp}_${Math.random().toString(36).substring(2, 9)}`,
    accountId: sanitizedAccount,
    sessionId: effectiveSessionId,
    timestamp: effectiveTimestamp,
  };

  const existing = loadBehaviouralEvents(sanitizedAccount);
  existing.push(event);
  saveBehaviouralEvents(sanitizedAccount, existing);

  return event;
}

export function clearBehaviouralEvents(accountId?: string | null): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  try {
    const key = getBehaviouralStorageKey(accountId);
    localStorage.removeItem(key);
  } catch (err) {
    console.warn('[BehaviouralEvents] Failed to clear events:', err);
  }
}

/**
 * Maps legacy telemetry event names to canonical BehaviouralEventType
 */
export function mapLegacyEventType(legacyType: string): BehaviouralEventType {
  switch (legacyType) {
    case 'impression':
      return 'VIDEO_IMPRESSION';
    case 'click':
      return 'VIDEO_CLICK';
    case 'watch_start':
      return 'VIDEO_PLAY';
    case 'watch_progress':
      return 'VIDEO_PROGRESS';
    case 'watch_complete':
      return 'VIDEO_COMPLETED';
    case 'skip':
      return 'VIDEO_ABANDONED';
    case 'replay':
      return 'VIDEO_REPLAYED';
    default:
      return 'VIDEO_PROGRESS';
  }
}

