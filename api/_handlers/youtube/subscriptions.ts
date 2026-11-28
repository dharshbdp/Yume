import type { IncomingMessage, ServerResponse } from 'http';
import { getValidAccessToken } from '../../_lib/session.js';
import { fetchSubscriptions, fetchAllSubscriptions } from '../../_lib/google.js';

// Account-specific cache for full subscriptions list: key = accountId
interface SubscriptionsCacheEntry {
  subscriptions: any[];
  timestamp: number;
}
const subscriptionsCache = new Map<string, SubscriptionsCacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pageToken = url.searchParams.get('pageToken') || undefined;
  const bypassCache = url.searchParams.get('refresh') === 'true';

  res.setHeader('Content-Type', 'application/json');

  const auth = await getValidAccessToken(req, res);
  if (!auth) {
    res.statusCode = 401;
    res.end(
      JSON.stringify({
        error: 'unauthenticated',
        message: 'Active Google account session required.',
      })
    );
    return;
  }

  const accountId = auth.account.user.id;

  try {
    // 1. Single-page mode if specific pageToken requested
    if (pageToken) {
      const data = await fetchSubscriptions(auth.accessToken, pageToken);
      const subscriptions = (data.items || [])
        .map((item: any) => ({
          id: item.id,
          channelId: item.snippet?.resourceId?.channelId,
          title: item.snippet?.title || 'Unknown Channel',
          description: item.snippet?.description || '',
          thumbnailUrl:
            item.snippet?.thumbnails?.high?.url ||
            item.snippet?.thumbnails?.medium?.url ||
            item.snippet?.thumbnails?.default?.url ||
            '',
          totalItemCount: item.contentDetails?.totalItemCount || 0,
        }))
        .filter((sub: any) => Boolean(sub.channelId));

      console.log('[Subscriptions API Diagnostics]', {
        mode: 'single-page',
        resultsPerPage: subscriptions.length,
        nextPageTokenPresent: Boolean(data.nextPageToken),
        totalSubscriptionsRetrieved: subscriptions.length,
      });

      res.statusCode = 200;
      res.end(
        JSON.stringify({
          subscriptions,
          nextPageToken: data.nextPageToken,
          pageInfo: data.pageInfo,
        })
      );
      return;
    }

    // 2. Full-pagination mode: check account cache first unless refresh is requested
    if (!bypassCache) {
      const cached = subscriptionsCache.get(accountId);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        console.log('[Subscriptions API Diagnostics]', {
          source: 'cache',
          pageNumber: 1,
          resultsPerPage: cached.subscriptions.length,
          nextPageTokenPresent: false,
          totalSubscriptionsRetrieved: cached.subscriptions.length,
        });

        res.statusCode = 200;
        res.end(
          JSON.stringify({
            subscriptions: cached.subscriptions,
            totalCount: cached.subscriptions.length,
            cached: true,
          })
        );
        return;
      }
    }

    // 3. Auto-paginate all subscription pages
    const rawItems = await fetchAllSubscriptions(auth.accessToken, (diag) => {
      console.log('[Subscriptions API Diagnostics]', {
        pageNumber: diag.pageNumber,
        resultsPerPage: diag.resultsPerPage,
        nextPageTokenPresent: diag.nextPageTokenPresent,
        totalSubscriptionsRetrieved: diag.totalSubscriptionsRetrieved,
      });
    });

    const subscriptions = rawItems
      .map((item: any) => ({
        id: item.id,
        channelId: item.snippet?.resourceId?.channelId,
        title: item.snippet?.title || 'Unknown Channel',
        description: item.snippet?.description || '',
        thumbnailUrl:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          '',
        totalItemCount: item.contentDetails?.totalItemCount || 0,
      }))
      .filter((sub: any) => Boolean(sub.channelId));

    // Audit target creators check (Requirement 1 & 7)
    const is3B1BSubscribed = subscriptions.some((s) => s.channelId === 'UCYO_jab_esuFRV4b17AJtAw');
    const isKurzgesagtSubscribed = subscriptions.some((s) => s.channelId === 'UCsXVk37bltHxD1rDPwtNM8Q');
    console.log('[Subscription Audit] Target Creators Check:', {
      totalSubscriptionsRetrieved: subscriptions.length,
      '3Blue1Brown (UCYO_jab_esuFRV4b17AJtAw)': is3B1BSubscribed,
      'Kurzgesagt (UCsXVk37bltHxD1rDPwtNM8Q)': isKurzgesagtSubscribed,
    });

    // Cache the complete subscriptions list for this account
    subscriptionsCache.set(accountId, {
      subscriptions,
      timestamp: Date.now(),
    });

    res.statusCode = 200;
    res.end(
      JSON.stringify({
        subscriptions,
        totalCount: subscriptions.length,
        cached: false,
      })
    );
  } catch (err: any) {
    console.error('[YouTube API] Subscriptions fetch error:', err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'fetch_failed', message: err?.message || 'Failed to fetch subscriptions' }));
  }
}

