import {
  loadPendingSyncEvents,
  markEventsSynced,
  getEventSyncStatus,
  updateEventSyncStatus,
  loadBehaviouralEvents,
  saveBehaviouralEvents,
  mergeEventSets,
  BehaviouralEvent,
} from './behaviouralEvents';
import { uploadEventsBatch, downloadServerEvents } from '../api/syncApi';

let isSyncInProgress = false;
let syncListenersInitialized = false;

/**
 * Synchronizes pending local events to the server.
 * Handles offline detection, batch uploading, and failure tracking.
 */
export async function syncPendingEvents(accountId: string | null | undefined): Promise<{
  syncedCount: number;
  remainingPending: number;
  success: boolean;
}> {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  if (sanitized === 'guest') {
    return { syncedCount: 0, remainingPending: 0, success: true };
  }

  if (isSyncInProgress) {
    return { syncedCount: 0, remainingPending: loadPendingSyncEvents(sanitized).length, success: false };
  }

  const pending = loadPendingSyncEvents(sanitized);
  if (pending.length === 0) {
    return { syncedCount: 0, remainingPending: 0, success: true };
  }

  // Check browser online status
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' && !navigator.onLine) {
    console.log('[EventSync] Device is offline, holding pending events in queue');
    return { syncedCount: 0, remainingPending: pending.length, success: false };
  }

  isSyncInProgress = true;
  try {
    // Send in batches of up to 100
    const batch = pending.slice(0, 100);
    const response = await uploadEventsBatch(batch);

    if (response.success) {
      const syncedIds = batch.map((e) => e.eventId);
      markEventsSynced(sanitized, syncedIds);

      // If server returned merged events, reconcile with local storage
      if (Array.isArray(response.events) && response.events.length > 0) {
        const local = loadBehaviouralEvents(sanitized);
        const reconciled = mergeEventSets(local, response.events);
        saveBehaviouralEvents(sanitized, reconciled);
      }

      const remaining = loadPendingSyncEvents(sanitized);
      return {
        syncedCount: batch.length,
        remainingPending: remaining.length,
        success: true,
      };
    } else {
      throw new Error(response.message || 'Sync rejected by server');
    }
  } catch (err) {
    console.warn('[EventSync] Sync attempt failed, queue retained:', err);
    const current = getEventSyncStatus(sanitized);
    updateEventSyncStatus(sanitized, {
      failedEvents: current.failedEvents + 1,
    });
    return {
      syncedCount: 0,
      remainingPending: pending.length,
      success: false,
    };
  } finally {
    isSyncInProgress = false;
  }
}

/**
 * Hydrates cloud events on new device login or fresh session
 */
export async function hydrateEventsFromCloud(accountId: string | null | undefined): Promise<number> {
  const sanitized = accountId && accountId.trim() ? accountId.trim() : 'guest';
  if (sanitized === 'guest') return 0;

  try {
    const response = await downloadServerEvents();
    if (response.success && Array.isArray(response.events) && response.events.length > 0) {
      const local = loadBehaviouralEvents(sanitized);
      const merged = mergeEventSets(local, response.events);
      saveBehaviouralEvents(sanitized, merged);

      updateEventSyncStatus(sanitized, {
        totalEvents: merged.length,
        syncedEvents: merged.length,
        lastSyncTimestamp: response.lastSyncTimestamp || Date.now(),
      });

      return response.events.length;
    }
    return 0;
  } catch (err) {
    console.warn('[EventSync] Could not hydrate cloud events:', err);
    return 0;
  }
}

/**
 * Initializes automatic background synchronization and online listener
 */
export function initSyncManager(getActiveAccountId: () => string | null | undefined): void {
  if (typeof window === 'undefined' || syncListenersInitialized) return;

  syncListenersInitialized = true;

  // Flush pending events when connection is restored
  window.addEventListener('online', () => {
    const accountId = getActiveAccountId();
    if (accountId && accountId !== 'guest') {
      console.log('[EventSync] Network restored. Flushing pending events...');
      syncPendingEvents(accountId).catch(() => {});
    }
  });

  // Periodic flush every 60 seconds
  setInterval(() => {
    const accountId = getActiveAccountId();
    if (accountId && accountId !== 'guest') {
      syncPendingEvents(accountId).catch(() => {});
    }
  }, 60000);
}

