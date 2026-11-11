import { Category } from '../types';
import {
  BehaviouralEvent,
  BehaviouralEventType,
  recordBehaviouralEvent,
  loadBehaviouralEvents,
  clearBehaviouralEvents,
  mapLegacyEventType,
  getActiveSessionId,
  getBehaviouralStorageKey,
} from './behaviouralEvents';
import {
  analyzeSession,
  computeAggregateBehaviouralMetrics,
  SessionInterestSummary,
  AggregateBehaviouralMetrics,
} from './sessionIntelligence';

export * from './behaviouralEvents';
export * from './sessionIntelligence';

export type TelemetryEventType =
  | 'impression'
  | 'click'
  | 'watch_start'
  | 'watch_progress'
  | 'watch_complete'
  | 'skip'
  | 'replay'
  | BehaviouralEventType;

export interface TelemetryEvent {
  id: string;
  eventType: TelemetryEventType;
  videoId: string;
  channelId?: string;
  channelTitle?: string;
  category?: Category;
  surface: 'long_form' | 'shorts';
  dwellSeconds?: number;
  durationSeconds?: number;
  progressSeconds?: number;
  completionRate?: number; // 0.0 to 1.0
  timestamp: number;
}

const TELEMETRY_STORAGE_PREFIX = 'yume_telemetry_';
const MAX_BUFFERED_EVENTS = 200;

export function getTelemetryStorageKey(accountId?: string | null): string {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  return `${TELEMETRY_STORAGE_PREFIX}${sanitized}`;
}

/**
 * Calculates exponential half-life decay factor (0.0 to 1.0)
 * Default half-life: 7 days
 */
export function computeExponentialDecay(
  timestamp: number,
  halfLifeDays: number = 7,
  now: number = Date.now()
): number {
  if (timestamp > now) return 1.0;
  const elapsedMs = Math.max(0, now - timestamp);
  const halfLifeMs = halfLifeDays * 24 * 60 * 60 * 1000;
  return Math.pow(0.5, elapsedMs / halfLifeMs);
}

export function loadTelemetryEvents(accountId?: string | null): TelemetryEvent[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return [];
  }

  try {
    const key = getTelemetryStorageKey(accountId);
    const raw = localStorage.getItem(key);
    if (!raw) {
      // Fallback: check behavioural events
      const bEvents = loadBehaviouralEvents(accountId);
      if (bEvents.length > 0) {
        return bEvents.map((b) => ({
          id: b.eventId,
          eventType: b.eventType,
          videoId: b.videoId || '',
          channelId: b.channelId,
          channelTitle: b.channelTitle,
          category: b.category,
          surface: b.contentType === 'SHORT' ? 'shorts' : 'long_form',
          dwellSeconds: b.watchedDuration,
          durationSeconds: b.duration,
          progressSeconds: b.watchedDuration,
          completionRate: typeof b.playbackPercentage === 'number' ? b.playbackPercentage / 100 : undefined,
          timestamp: b.timestamp,
        }));
      }
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[Telemetry] Failed to load telemetry events:', err);
    return [];
  }
}

export function saveTelemetryEvents(accountId: string | null | undefined, events: TelemetryEvent[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }

  try {
    const key = getTelemetryStorageKey(accountId);
    // Keep most recent events within buffer boundary
    const bounded = events.slice(-MAX_BUFFERED_EVENTS);
    localStorage.setItem(key, JSON.stringify(bounded));
  } catch (err) {
    console.warn('[Telemetry] Failed to persist telemetry events:', err);
  }
}

export function recordTelemetryEvent(
  accountId: string | null | undefined,
  eventData: Omit<TelemetryEvent, 'id' | 'timestamp'>
): TelemetryEvent {
  const event: TelemetryEvent = {
    ...eventData,
    id: `tel_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    timestamp: Date.now(),
  };

  const existing = loadTelemetryEvents(accountId);
  existing.push(event);
  saveTelemetryEvents(accountId, existing);

  // Synchronize to unified behavioural events bus
  try {
    const canonicalType = mapLegacyEventType(String(eventData.eventType));
    recordBehaviouralEvent(accountId, {
      eventType: canonicalType,
      videoId: eventData.videoId,
      channelId: eventData.channelId,
      channelTitle: eventData.channelTitle,
      category: eventData.category,
      duration: eventData.durationSeconds,
      watchedDuration: eventData.dwellSeconds || eventData.progressSeconds,
      playbackPercentage:
        typeof eventData.completionRate === 'number'
          ? Math.round(eventData.completionRate * 100)
          : undefined,
      contentType: eventData.surface === 'shorts' ? 'SHORT' : 'REGULAR',
      sourceShelf: 'telemetry_bridge',
    });
  } catch {
    // Non-blocking sync
  }

  return event;
}

export function clearTelemetryEvents(accountId?: string | null): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return;
  }
  try {
    const key = getTelemetryStorageKey(accountId);
    localStorage.removeItem(key);
    clearBehaviouralEvents(accountId);
  } catch (err) {
    console.warn('[Telemetry] Failed to clear telemetry events:', err);
  }
}

export interface TelemetryAffinities {
  channelAdjustments: Record<string, number>;
  categoryAdjustments: Record<string, number>;
  completedVideoIds: Set<string>;
  skippedVideoIds: Set<string>;
  replayedVideoIds: Set<string>;
  shortTermBoosts?: {
    channels: Record<string, number>;
    categories: Record<string, number>;
  };
}

/**
 * Aggregates behavioral telemetry events into decayed affinity modifiers.
 * Supports both legacy telemetry event types and unified behavioural event types.
 */
export function computeTelemetryAffinities(
  events: (TelemetryEvent | BehaviouralEvent)[],
  now: number = Date.now()
): TelemetryAffinities {
  const channelAdjustments: Record<string, number> = {};
  const categoryAdjustments: Record<string, number> = {};
  const completedVideoIds = new Set<string>();
  const skippedVideoIds = new Set<string>();
  const replayedVideoIds = new Set<string>();

  for (const rawEvent of events) {
    const event = rawEvent as any;
    const decay = computeExponentialDecay(event.timestamp, 7, now);
    const chId = event.channelId;
    const cat = event.category;
    const vId = event.videoId;
    const type = event.eventType;

    // 1. Completion Signals
    if (type === 'watch_complete' || type === 'VIDEO_COMPLETED' || type === 'SHORTS_COMPLETED') {
      if (vId) completedVideoIds.add(vId);
      if (chId) {
        channelAdjustments[chId] = (channelAdjustments[chId] || 0) + 3.0 * decay;
      }
      if (cat && cat !== 'All') {
        categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) + 2.0 * decay;
      }
    }
    // 2. Replay Signals
    else if (type === 'replay' || type === 'VIDEO_REPLAYED' || type === 'SHORTS_REPLAYED') {
      if (vId) replayedVideoIds.add(vId);
      if (chId) {
        channelAdjustments[chId] = (channelAdjustments[chId] || 0) + 4.0 * decay;
      }
      if (cat && cat !== 'All') {
        categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) + 2.5 * decay;
      }
    }
    // 3. Negative Abandonment / Skip Signals
    else if (type === 'skip' || type === 'VIDEO_ABANDONED' || type === 'SHORTS_SWIPE_AWAY') {
      if (vId) skippedVideoIds.add(vId);
      if (chId) {
        channelAdjustments[chId] = (channelAdjustments[chId] || 0) - 1.2 * decay;
      }
      if (cat && cat !== 'All') {
        categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) - 0.8 * decay;
      }
    }
    // 4. Explicit Likes
    else if (type === 'VIDEO_LIKED') {
      if (chId) {
        channelAdjustments[chId] = (channelAdjustments[chId] || 0) + 2.5 * decay;
      }
      if (cat && cat !== 'All') {
        categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) + 1.5 * decay;
      }
    }
    // 5. Explicit Dislikes
    else if (type === 'VIDEO_DISLIKED') {
      if (vId) skippedVideoIds.add(vId);
      if (chId) {
        channelAdjustments[chId] = (channelAdjustments[chId] || 0) - 3.5 * decay;
      }
      if (cat && cat !== 'All') {
        categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) - 2.0 * decay;
      }
    }
    // 6. High Dwell Progress
    else if (type === 'watch_progress' || type === 'VIDEO_PROGRESS') {
      const dwell = event.dwellSeconds || event.watchedDuration || 0;
      if (dwell >= 60) {
        const dwellBoost = Math.min(1.5, (dwell / 180) * decay);
        if (chId) {
          channelAdjustments[chId] = (channelAdjustments[chId] || 0) + dwellBoost;
        }
        if (cat && cat !== 'All') {
          categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) + dwellBoost * 0.5;
        }
      }
    }
  }

  return {
    channelAdjustments,
    categoryAdjustments,
    completedVideoIds,
    skippedVideoIds,
    replayedVideoIds,
  };
}
