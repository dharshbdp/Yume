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

export interface EventSyncStatus {
  accountId: string;
  totalEvents: number;
  syncedEvents: number;
  pendingEvents: number;
  failedEvents: number;
  lastSyncTimestamp: number | null;
}

const BEHAVIOURAL_STORAGE_PREFIX = 'yume_behavioural_events_';
const PENDING_SYNC_PREFIX = 'yume_pending_sync_events_';
const SYNC_STATUS_PREFIX = 'yume_sync_status_';
const LEGACY_TELEMETRY_PREFIX = 'yume_telemetry_';
const MAX_BUFFERED_EVENTS = 1000;
const MAX_RETENTION_DAYS = 30;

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

export function getPendingSyncStorageKey(accountId?: string | null): string {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  return `${PENDING_SYNC_PREFIX}${sanitized}`;
}

export function getSyncStatusStorageKey(accountId?: string | null): string {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  return `${SYNC_STATUS_PREFIX}${sanitized}`;
}

/**
 * Validates event timestamp: Must be numeric, positive, and not skewed > 2 minutes into the future.
 */
export function isValidEventTimestamp(timestamp: number): boolean {
  if (typeof timestamp !== 'number' || isNaN(timestamp)) return false;
  const now = Date.now();
  return timestamp >= 1577836800000 && timestamp <= now + 120000;
}

// In-memory deduplication and throttle cache
interface ThrottleRecord {
  lastTimestamp: number;
  lastProgress?: number;
}
const recentEventThrottles = new Map<string, ThrottleRecord>();

/**
 * Checks whether an incoming event is a redundant duplicate or high-frequency spam.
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
 * Prunes events older than retention period (default 30 days) to prevent unbounded local storage growth.
 */
export function pruneExpiredEvents(
  events: BehaviouralEvent[],
  retentionDays: number = MAX_RETENTION_DAYS
): { active: BehaviouralEvent[]; prunedCount: number } {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const filtered: BehaviouralEvent[] = [];
  let prunedCount = 0;

  for (const e of events) {
    if (e.timestamp >= cutoff) {
      filtered.push(e);
    } else {
      prunedCount += 1;
    }
  }

  const bounded = filtered.slice(-MAX_BUFFERED_EVENTS);
  const extraPruned = filtered.length - bounded.length;

  return { active: bounded, prunedCount: prunedCount + extraPruned };
}

/**
 * Deterministically merges two event sets, deduplicating by eventId and resolving conflicts.
 */
export function mergeEventSets(
  primary: BehaviouralEvent[],
  incoming: BehaviouralEvent[]
): BehaviouralEvent[] {
  const map = new Map<string, BehaviouralEvent>();

  for (const e of primary) {
    if (e.eventId) map.set(e.eventId, e);
  }

  for (const e of incoming) {
    if (!e.eventId) continue;
    if (!map.has(e.eventId)) {
      map.set(e.eventId, e);
    } else {
      // Conflict resolution: prefer event with higher playback completion or latest timestamp
      const existing = map.get(e.eventId)!;
      const existingPct = existing.playbackPercentage || 0;
      const incomingPct = e.playbackPercentage || 0;
      if (incomingPct > existingPct || (incomingPct === existingPct && e.timestamp > existing.timestamp)) {
        map.set(e.eventId, e);
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => a.timestamp - b.timestamp);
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
      if (Array.isArray(parsed)) {
        return parsed.filter((e) => isValidEventTimestamp(e.timestamp));
      }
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
    const valid = events.filter((e) => isValidEventTimestamp(e.timestamp));
    const { active } = pruneExpiredEvents(valid);
    const bounded = active.slice(-MAX_BUFFERED_EVENTS);
    localStorage.setItem(key, JSON.stringify(bounded));
  } catch (err) {
    console.warn('[BehaviouralEvents] Failed to persist events:', err);
  }
}

/**
 * Loads pending events awaiting synchronization to the backend.
 */
export function loadPendingSyncEvents(accountId?: string | null): BehaviouralEvent[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return [];
  }
  try {
    const key = getPendingSyncStorageKey(accountId);
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePendingSyncEvents(
  accountId: string | null | undefined,
  events: BehaviouralEvent[]
): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  try {
    const key = getPendingSyncStorageKey(accountId);
    localStorage.setItem(key, JSON.stringify(events));
  } catch (err) {
    console.warn('[BehaviouralEvents] Failed to persist pending sync queue:', err);
  }
}

export function clearPendingSyncEvents(accountId?: string | null): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  try {
    const key = getPendingSyncStorageKey(accountId);
    localStorage.removeItem(key);
  } catch (err) {
    console.warn('[BehaviouralEvents] Failed to clear pending sync queue:', err);
  }
}

export function enqueuePendingEvent(
  accountId: string | null | undefined,
  event: BehaviouralEvent
): void {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  if (sanitized === 'guest') return; // Guest activity is strictly local

  const existing = loadPendingSyncEvents(sanitized);
  existing.push(event);
  savePendingSyncEvents(sanitized, existing);
}

export function markEventsSynced(
  accountId: string | null | undefined,
  syncedEventIds: string[]
): void {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  const existing = loadPendingSyncEvents(sanitized);
  const idSet = new Set(syncedEventIds);
  const remaining = existing.filter((e) => !idSet.has(e.eventId));
  savePendingSyncEvents(sanitized, remaining);

  // Update sync status
  const currentStatus = getEventSyncStatus(sanitized);
  updateEventSyncStatus(sanitized, {
    syncedEvents: currentStatus.syncedEvents + syncedEventIds.length,
    pendingEvents: remaining.length,
    lastSyncTimestamp: Date.now(),
  });
}

export function getEventSyncStatus(accountId?: string | null): EventSyncStatus {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return {
      accountId: sanitized,
      totalEvents: 0,
      syncedEvents: 0,
      pendingEvents: 0,
      failedEvents: 0,
      lastSyncTimestamp: null,
    };
  }

  try {
    const key = getSyncStatusStorageKey(sanitized);
    const raw = localStorage.getItem(key);
    const total = loadBehaviouralEvents(sanitized).length;
    const pending = loadPendingSyncEvents(sanitized).length;

    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        accountId: sanitized,
        totalEvents: total,
        syncedEvents: typeof parsed.syncedEvents === 'number' ? parsed.syncedEvents : Math.max(0, total - pending),
        pendingEvents: pending,
        failedEvents: parsed.failedEvents || 0,
        lastSyncTimestamp: parsed.lastSyncTimestamp || null,
      };
    }

    return {
      accountId: sanitized,
      totalEvents: total,
      syncedEvents: Math.max(0, total - pending),
      pendingEvents: pending,
      failedEvents: 0,
      lastSyncTimestamp: null,
    };
  } catch {
    return {
      accountId: sanitized,
      totalEvents: 0,
      syncedEvents: 0,
      pendingEvents: 0,
      failedEvents: 0,
      lastSyncTimestamp: null,
    };
  }
}

export function updateEventSyncStatus(
  accountId: string | null | undefined,
  updates: Partial<EventSyncStatus>
): EventSyncStatus {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  const current = getEventSyncStatus(sanitized);
  const next: EventSyncStatus = {
    ...current,
    ...updates,
    accountId: sanitized,
  };

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const key = getSyncStatusStorageKey(sanitized);
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  return next;
}

/**
 * Records a unified behavioural event with account isolation, timestamp validation, and offline queueing.
 */
export function recordBehaviouralEvent(
  accountId: string | null | undefined,
  eventInput: BehaviouralEventInput
): BehaviouralEvent | null {
  const sanitizedAccount = accountId && accountId.trim() ? accountId.trim() : 'guest';
  const effectiveSessionId = eventInput.sessionId || getActiveSessionId();
  const effectiveTimestamp = eventInput.timestamp || Date.now();

  // Validate timestamp integrity
  if (!isValidEventTimestamp(effectiveTimestamp)) {
    console.warn('[BehaviouralEvents] Discarded event with invalid/skewed timestamp:', effectiveTimestamp);
    return null;
  }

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

  // Queue for cloud sync if authenticated user
  if (sanitizedAccount !== 'guest') {
    enqueuePendingEvent(sanitizedAccount, event);
  }

  return event;
}

export function clearBehaviouralEvents(accountId?: string | null): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  try {
    const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
    localStorage.removeItem(getBehaviouralStorageKey(sanitized));
    localStorage.removeItem(getPendingSyncStorageKey(sanitized));
    localStorage.removeItem(getSyncStatusStorageKey(sanitized));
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
