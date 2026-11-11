import type { IncomingMessage, ServerResponse } from 'http';
import { getSession, getActiveAccount } from '../_lib/session';

interface ServerEventRecord {
  events: any[];
  lastSync: number;
}

// In-memory server-side event store partitioned by account ID
const SERVER_EVENT_STORE = new Map<string, ServerEventRecord>();

function isValidEventTimestamp(timestamp: number): boolean {
  if (typeof timestamp !== 'number' || isNaN(timestamp)) return false;
  const now = Date.now();
  return timestamp >= 1577836800000 && timestamp <= now + 120000;
}

function parseJsonBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) {
        // 2MB limit
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', (err) => reject(err));
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  const session = getSession(req);
  const activeRecord = getActiveAccount(session);
  const accountId = activeRecord ? activeRecord.user.id : 'guest';

  if (req.method === 'GET') {
    // Hydrate events from server store
    const store = SERVER_EVENT_STORE.get(accountId) || { events: [], lastSync: Date.now() };
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        success: true,
        accountId,
        events: store.events,
        lastSyncTimestamp: store.lastSync,
        serverTimestamp: Date.now(),
      })
    );
    return;
  }

  if (req.method === 'POST') {
    try {
      const data = await parseJsonBody(req);
      const incomingEvents: any[] = Array.isArray(data.events) ? data.events : [];

      // Validate & clean incoming events
      const validEvents = incomingEvents.filter((e) => {
        return (
          e &&
          typeof e === 'object' &&
          typeof e.eventId === 'string' &&
          e.eventId.trim().length > 0 &&
          isValidEventTimestamp(e.timestamp)
        );
      });

      // Get or create account store
      let record = SERVER_EVENT_STORE.get(accountId);
      if (!record) {
        record = { events: [], lastSync: Date.now() };
        SERVER_EVENT_STORE.set(accountId, record);
      }

      // Merge & deduplicate
      const eventMap = new Map<string, any>();
      for (const e of record.events) {
        if (e.eventId) eventMap.set(e.eventId, e);
      }

      for (const e of validEvents) {
        if (!e.eventId) continue;
        if (!eventMap.has(e.eventId)) {
          // Tag server received timestamp
          eventMap.set(e.eventId, { ...e, accountId });
        } else {
          // Conflict resolution: pick higher completion percentage or latest timestamp
          const existing = eventMap.get(e.eventId);
          const exPct = existing.playbackPercentage || 0;
          const inPct = e.playbackPercentage || 0;
          if (inPct > exPct || (inPct === exPct && e.timestamp > existing.timestamp)) {
            eventMap.set(e.eventId, { ...e, accountId });
          }
        }
      }

      // Bound to maximum 2,000 events per account
      const merged = Array.from(eventMap.values())
        .sort((a, b) => a.timestamp - b.timestamp)
        .slice(-2000);

      record.events = merged;
      record.lastSync = Date.now();

      res.statusCode = 200;
      res.end(
        JSON.stringify({
          success: true,
          accountId,
          syncedCount: validEvents.length,
          totalEventsCount: merged.length,
          lastSyncTimestamp: record.lastSync,
          serverTimestamp: Date.now(),
          events: merged,
        })
      );
    } catch (err: any) {
      console.error('[Sync API Error]:', err);
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          success: false,
          error: 'invalid_request',
          message: err?.message || 'Failed to process sync request',
        })
      );
    }
    return;
  }

  res.statusCode = 405;
  res.end(JSON.stringify({ error: 'method_not_allowed' }));
}

