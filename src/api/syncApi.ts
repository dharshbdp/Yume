import { BehaviouralEvent } from '../engine/behaviouralEvents';

function getBaseOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://127.0.0.1:3000';
}

export interface SyncApiResponse {
  success: boolean;
  accountId: string;
  syncedCount?: number;
  totalEventsCount?: number;
  lastSyncTimestamp?: number;
  serverTimestamp: number;
  events?: BehaviouralEvent[];
  error?: string;
  message?: string;
}

export async function uploadEventsBatch(
  events: BehaviouralEvent[]
): Promise<SyncApiResponse> {
  const url = new URL('/api/behavioural/sync', getBaseOrigin());

  const res = await fetch(url.toString(), {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ events }),
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to sync events (${res.status})`);
  }

  return res.json();
}

export async function downloadServerEvents(): Promise<SyncApiResponse> {
  const url = new URL('/api/behavioural/sync', getBaseOrigin());

  const res = await fetch(url.toString(), {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to retrieve server events (${res.status})`);
  }

  return res.json();
}

