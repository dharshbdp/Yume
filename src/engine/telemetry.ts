import { Category } from '../types';

export type TelemetryEventType =
  | 'impression'
  | 'click'
  | 'watch_start'
  | 'watch_progress'
  | 'watch_complete'
  | 'skip'
  | 'replay';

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
  try {
    const key = getTelemetryStorageKey(accountId);
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[Telemetry] Failed to load telemetry events:', err);
    return [];
  }
}

export function saveTelemetryEvents(accountId: string | null | undefined, events: TelemetryEvent[]): void {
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
  return event;
}

export function clearTelemetryEvents(accountId?: string | null): void {
  try {
    const key = getTelemetryStorageKey(accountId);
    localStorage.removeItem(key);
  } catch (err) {
    console.warn('[Telemetry] Failed to clear telemetry events:', err);
  }
}

export interface TelemetryAffinities {
  channelAdjustments: Record<string, number>;
  categoryAdjustments: Record<string, number>;
  completedVideoIds: Set<string>;
  skippedVideoIds: Set<string>;
}

/**
 * Aggregates behavioral telemetry events into decayed affinity modifiers
 */
export function computeTelemetryAffinities(
  events: TelemetryEvent[],
  now: number = Date.now()
): TelemetryAffinities {
  const channelAdjustments: Record<string, number> = {};
  const categoryAdjustments: Record<string, number> = {};
  const completedVideoIds = new Set<string>();
  const skippedVideoIds = new Set<string>();

  for (const event of events) {
    const decay = computeExponentialDecay(event.timestamp, 7, now);
    const chId = event.channelId;
    const cat = event.category;

    switch (event.eventType) {
      case 'watch_complete': {
        completedVideoIds.add(event.videoId);
        if (chId) {
          channelAdjustments[chId] = (channelAdjustments[chId] || 0) + 3.0 * decay;
        }
        if (cat && cat !== 'All') {
          categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) + 2.0 * decay;
        }
        break;
      }
      case 'replay': {
        if (chId) {
          channelAdjustments[chId] = (channelAdjustments[chId] || 0) + 4.0 * decay;
        }
        if (cat && cat !== 'All') {
          categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) + 2.5 * decay;
        }
        break;
      }
      case 'skip': {
        skippedVideoIds.add(event.videoId);
        if (chId) {
          // Penalize channel slightly (-1.2 * decay)
          channelAdjustments[chId] = (channelAdjustments[chId] || 0) - 1.2 * decay;
        }
        if (cat && cat !== 'All') {
          categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) - 0.8 * decay;
        }
        break;
      }
      case 'watch_progress': {
        // High dwell (> 60s) awards incremental affinity
        const dwell = event.dwellSeconds || 0;
        if (dwell >= 60) {
          const dwellBoost = Math.min(1.5, (dwell / 180) * decay);
          if (chId) {
            channelAdjustments[chId] = (channelAdjustments[chId] || 0) + dwellBoost;
          }
          if (cat && cat !== 'All') {
            categoryAdjustments[cat] = (categoryAdjustments[cat] || 0) + dwellBoost * 0.5;
          }
        }
        break;
      }
      default:
        break;
    }
  }

  return {
    channelAdjustments,
    categoryAdjustments,
    completedVideoIds,
    skippedVideoIds,
  };
}

