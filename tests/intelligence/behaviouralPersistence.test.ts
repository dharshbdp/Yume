// Node environment polyfill for browser globals
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    location: { origin: 'http://localhost:3000' },
  };
}

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => store.get(key) || null,
  setItem: (key: string, val: string) => store.set(key, val),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
};

(globalThis as any).sessionStorage = {
  getItem: (key: string) => store.get(key) || null,
  setItem: (key: string, val: string) => store.set(key, val),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
};

import {
  recordBehaviouralEvent,
  loadBehaviouralEvents,
  clearBehaviouralEvents,
  isValidEventTimestamp,
  pruneExpiredEvents,
  mergeEventSets,
  loadPendingSyncEvents,
  savePendingSyncEvents,
  enqueuePendingEvent,
  markEventsSynced,
  getEventSyncStatus,
  updateEventSyncStatus,
  clearPendingSyncEvents,
  BehaviouralEvent,
} from '../../src/engine/behaviouralEvents';
import {
  aggregateBehaviouralProfile,
  AggregatedBehaviouralProfile,
} from '../../src/engine/behaviouralAggregator';
import {
  calculateShortsCompletionThreshold,
  getShortsDurationSeconds,
} from '../../src/components/player/ShortsPlayer';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function runBehaviouralPersistenceTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING YUME PHASE 5B: PERSISTENCE & SYNC RECONCILIATION TESTS');
  console.log('===============================================================\n');

  let passed = 0;
  store.clear();

  // -------------------------------------------------------------------------
  // TEST 1: Timestamp Validation (rejects pre-2020 or future skewed timestamps)
  // -------------------------------------------------------------------------
  console.log('Test 1: Timestamp validation for telemetry integrity...');
  {
    const now = Date.now();
    assert(isValidEventTimestamp(now), 'Current timestamp must be valid');
    assert(isValidEventTimestamp(now - 1000 * 60 * 60 * 24), 'Yesterday timestamp must be valid');
    
    // Invalid timestamps
    assert(!isValidEventTimestamp(0), 'Unix epoch 0 must be rejected');
    assert(!isValidEventTimestamp(1500000000000), 'Timestamp before 2020 must be rejected');
    assert(!isValidEventTimestamp(now + 1000 * 60 * 10), 'Timestamp > 2 minutes in future must be rejected');
    assert(!isValidEventTimestamp(NaN), 'NaN timestamp must be rejected');

    console.log('  ✓ Pre-2020 and future-skewed timestamps successfully rejected.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 2: Event Storage & Offline Pending Queue
  // -------------------------------------------------------------------------
  console.log('\nTest 2: Event persistence and offline pending sync queue...');
  {
    store.clear();
    const accountId = 'user_google_persist_1';

    // Record an event
    const evt = recordBehaviouralEvent(accountId, {
      eventType: 'VIDEO_PLAY',
      videoId: 'v_persist_1',
      channelId: 'ch_veritasium',
      channelTitle: 'Veritasium',
      contentType: 'REGULAR',
      sourceShelf: 'for_you',
    });

    assert(evt !== null, 'Event should be recorded');
    
    // Check durable local storage
    const loaded = loadBehaviouralEvents(accountId);
    assert(loaded.length === 1, `Expected 1 persisted event, got ${loaded.length}`);
    assert(loaded[0].videoId === 'v_persist_1', 'Persisted video ID must match');

    // Check offline pending queue (non-guest account)
    const pending = loadPendingSyncEvents(accountId);
    assert(pending.length === 1, `Expected 1 pending sync event, got ${pending.length}`);
    assert(pending[0].eventId === evt!.eventId, 'Pending queue item ID must match recorded event');

    // Guest accounts should NOT enqueue for sync
    const guestEvt = recordBehaviouralEvent('guest', {
      eventType: 'VIDEO_PLAY',
      videoId: 'v_guest_1',
      contentType: 'REGULAR',
    });
    assert(guestEvt !== null, 'Guest event should be recorded locally');
    const guestPending = loadPendingSyncEvents('guest');
    assert(guestPending.length === 0, 'Guest events should not enqueue in sync queue');

    console.log('  ✓ Storage persistence and offline queueing verified.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 3: Sync Queue Flush & Status Tracking
  // -------------------------------------------------------------------------
  console.log('\nTest 3: Queue flushing and synchronization status tracking...');
  {
    const accountId = 'user_sync_test';
    clearBehaviouralEvents(accountId);
    clearPendingSyncEvents(accountId);

    // Enqueue 3 events
    const e1: BehaviouralEvent = {
      eventId: 'evt_sync_1',
      accountId,
      eventType: 'VIDEO_PLAY',
      timestamp: Date.now() - 3000,
      videoId: 'vid_1',
    };
    const e2: BehaviouralEvent = {
      eventId: 'evt_sync_2',
      accountId,
      eventType: 'VIDEO_PROGRESS',
      timestamp: Date.now() - 2000,
      videoId: 'vid_1',
      playbackPercentage: 50,
    };
    const e3: BehaviouralEvent = {
      eventId: 'evt_sync_3',
      accountId,
      eventType: 'VIDEO_COMPLETED',
      timestamp: Date.now() - 1000,
      videoId: 'vid_1',
      playbackPercentage: 100,
    };

    savePendingSyncEvents(accountId, [e1, e2, e3]);
    let pending = loadPendingSyncEvents(accountId);
    assert(pending.length === 3, 'Should have 3 pending events');

    // Simulate syncing e1 and e2
    markEventsSynced(accountId, ['evt_sync_1', 'evt_sync_2']);
    pending = loadPendingSyncEvents(accountId);
    assert(pending.length === 1, `Expected 1 remaining pending event, got ${pending.length}`);
    assert(pending[0].eventId === 'evt_sync_3', 'Remaining event must be evt_sync_3');

    // Check sync status updates
    const status = getEventSyncStatus(accountId);
    assert(status.pendingEvents === 1, 'Sync status pendingEvents should be 1');
    assert(status.syncedEvents >= 2, 'Sync status syncedEvents should be at least 2');

    console.log('  ✓ Queue flushing and sync status correctly updated.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 4: Conflict Resolution & Deterministic Set Merging
  // -------------------------------------------------------------------------
  console.log('\nTest 4: Conflict resolution and deterministic event merging...');
  {
    const baseTime = Date.now() - 50000;
    const localEvents: BehaviouralEvent[] = [
      {
        eventId: 'evt_conflict_1',
        accountId: 'user_merge',
        eventType: 'VIDEO_PROGRESS',
        timestamp: baseTime,
        videoId: 'vid_conflict',
        playbackPercentage: 30, // lower progress
      },
      {
        eventId: 'evt_local_only',
        accountId: 'user_merge',
        eventType: 'VIDEO_PLAY',
        timestamp: baseTime + 1000,
        videoId: 'vid_local',
      },
    ];

    const remoteEvents: BehaviouralEvent[] = [
      {
        eventId: 'evt_conflict_1',
        accountId: 'user_merge',
        eventType: 'VIDEO_PROGRESS',
        timestamp: baseTime + 5000,
        videoId: 'vid_conflict',
        playbackPercentage: 85, // higher progress wins!
      },
      {
        eventId: 'evt_remote_only',
        accountId: 'user_merge',
        eventType: 'VIDEO_LIKED',
        timestamp: baseTime + 2000,
        videoId: 'vid_remote',
      },
    ];

    const merged = mergeEventSets(localEvents, remoteEvents);
    assert(merged.length === 3, `Expected 3 merged events, got ${merged.length}`);

    // Verify conflicted event took higher playback percentage
    const resolved = merged.find((e) => e.eventId === 'evt_conflict_1');
    assert(resolved !== undefined, 'Conflicted event must exist in merged set');
    assert(
      resolved!.playbackPercentage === 85,
      `Expected higher progress 85% to win conflict, got ${resolved!.playbackPercentage}%`
    );

    // Verify ordering is chronological
    for (let i = 0; i < merged.length - 1; i++) {
      assert(
        merged[i].timestamp <= merged[i + 1].timestamp,
        'Merged events must be sorted chronologically by timestamp'
      );
    }

    console.log('  ✓ Deterministic conflict resolution by progress and timestamp verified.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 5: Retention Pruning (30-day cutoff & 1,000 count cap)
  // -------------------------------------------------------------------------
  console.log('\nTest 5: 30-day retention pruning and 1,000 buffer ceiling...');
  {
    const now = Date.now();
    const thirtyOneDaysAgo = now - 31 * 24 * 60 * 60 * 1000;
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;

    const eventsToPrune: BehaviouralEvent[] = [
      {
        eventId: 'old_1',
        accountId: 'user_retention',
        eventType: 'VIDEO_PLAY',
        timestamp: thirtyOneDaysAgo, // expired
        videoId: 'v_old',
      },
      {
        eventId: 'recent_1',
        accountId: 'user_retention',
        eventType: 'VIDEO_PLAY',
        timestamp: tenDaysAgo, // valid
        videoId: 'v_recent',
      },
      {
        eventId: 'current_1',
        accountId: 'user_retention',
        eventType: 'VIDEO_PLAY',
        timestamp: now, // valid
        videoId: 'v_curr',
      },
    ];

    const { active: pruned, prunedCount } = pruneExpiredEvents(eventsToPrune);
    assert(pruned.length === 2, `Expected 2 retained events, got ${pruned.length}`);
    assert(prunedCount === 1, `Expected 1 pruned event, got ${prunedCount}`);
    assert(!pruned.some((e) => e.eventId === 'old_1'), '31-day-old event must be pruned');

    // Test cap of 1,000 events
    const largeList: BehaviouralEvent[] = [];
    for (let i = 0; i < 1100; i++) {
      largeList.push({
        eventId: `evt_${i}`,
        accountId: 'user_retention',
        eventType: 'VIDEO_PLAY',
        timestamp: now - (1100 - i) * 1000,
        videoId: `vid_${i}`,
      });
    }

    const { active: capped, prunedCount: capPruned } = pruneExpiredEvents(largeList);
    assert(capped.length === 1000, `Expected capped 1000 events, got ${capped.length}`);
    assert(capPruned === 100, `Expected 100 excess events pruned, got ${capPruned}`);
    assert(capped[0].eventId === 'evt_100', 'Should retain most recent 1000 events (from index 100 to 1099)');

    console.log('  ✓ 30-day retention cutoff and 1,000 event buffer cap enforced.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 6: Duration-Aware Shorts Completion Thresholds
  // -------------------------------------------------------------------------
  console.log('\nTest 6: Duration-aware Shorts completion calculation...');
  {
    // ≤ 30s clips -> 80% (min 8s)
    const t15 = calculateShortsCompletionThreshold(15);
    assert(t15 === 12, `15s short threshold expected 12s (80%), got ${t15}`);

    const t30 = calculateShortsCompletionThreshold(30);
    assert(t30 === 24, `30s short threshold expected 24s (80%), got ${t30}`);

    // 30s < duration ≤ 60s clips -> 75%
    const t40 = calculateShortsCompletionThreshold(40);
    assert(t40 === 30, `40s short threshold expected 30s (75%), got ${t40}`);

    const t60 = calculateShortsCompletionThreshold(60);
    assert(t60 === 45, `60s short threshold expected 45s (75%), got ${t60}`);

    // > 60s clips (up to 180s) -> 70% (min 45s)
    const t120 = calculateShortsCompletionThreshold(120);
    assert(t120 === 84, `120s short threshold expected 84s (70%), got ${t120}`);

    const t180 = calculateShortsCompletionThreshold(180);
    assert(t180 === 126, `180s short threshold expected 126s (70%), got ${t180}`);

    // Test duration parsing helper
    const sec1 = getShortsDurationSeconds({ id: 's1', title: 'S1', description: '', thumbnailUrl: '', channelId: 'c1', channelTitle: 'C1', publishedAt: '', duration: '0:45' });
    assert(sec1 === 45, `Parsed mm:ss '0:45' should be 45, got ${sec1}`);

    const sec2 = getShortsDurationSeconds({ id: 's2', title: 'S2', description: '', thumbnailUrl: '', channelId: 'c2', channelTitle: 'C2', publishedAt: '', durationSeconds: 58 });
    assert(sec2 === 58, `durationSeconds 58 should take precedence, got ${sec2}`);

    console.log('  ✓ Adaptive duration-aware completion thresholds validated.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 7: Behavioural Aggregator & 48h Interest Drift
  // -------------------------------------------------------------------------
  console.log('\nTest 7: Aggregated profile computation & 48-hour interest drift...');
  {
    const now = Date.now();
    const accountId = 'user_analytics';
    const events: BehaviouralEvent[] = [
      // Veritasium: 2 plays, 1 completion (180s watch time)
      {
        eventId: 'agg_1',
        accountId,
        eventType: 'VIDEO_PLAY',
        timestamp: now - 3600 * 1000,
        videoId: 'v_veritasium_1',
        channelId: 'ch_veritasium',
        channelTitle: 'Veritasium',
        category: 'Science',
        watchedDuration: 180,
        playbackPercentage: 90,
      },
      {
        eventId: 'agg_2',
        accountId,
        eventType: 'VIDEO_COMPLETED',
        timestamp: now - 3500 * 1000,
        videoId: 'v_veritasium_1',
        channelId: 'ch_veritasium',
        channelTitle: 'Veritasium',
        category: 'Science',
        watchedDuration: 180,
        playbackPercentage: 100,
      },
      // 3Blue1Brown: 1 play, abandoned at 10s
      {
        eventId: 'agg_3',
        accountId,
        eventType: 'VIDEO_PLAY',
        timestamp: now - 1800 * 1000,
        videoId: 'v_3b1b_1',
        channelId: 'ch_3b1b',
        channelTitle: '3Blue1Brown',
        category: 'Education',
        watchedDuration: 10,
        playbackPercentage: 5,
      },
      {
        eventId: 'agg_4',
        accountId,
        eventType: 'VIDEO_ABANDONED',
        timestamp: now - 1790 * 1000,
        videoId: 'v_3b1b_1',
        channelId: 'ch_3b1b',
        channelTitle: '3Blue1Brown',
        category: 'Education',
        watchedDuration: 10,
      },
      // Older event (5 days ago) in "Gaming" topic
      {
        eventId: 'agg_5',
        accountId,
        eventType: 'VIDEO_PLAY',
        timestamp: now - 5 * 24 * 3600 * 1000,
        videoId: 'v_game_old',
        channelId: 'ch_gamer',
        channelTitle: 'RetroGaming',
        category: 'Gaming',
        watchedDuration: 60,
        playbackPercentage: 50,
      },
      // Recent event (yesterday) in "Artificial Intelligence" topic
      {
        eventId: 'agg_6',
        accountId,
        eventType: 'VIDEO_PLAY',
        timestamp: now - 20 * 3600 * 1000,
        videoId: 'v_ai_new',
        channelId: 'ch_ai',
        channelTitle: 'AI Research',
        category: 'Technology',
        watchedDuration: 120,
        playbackPercentage: 80,
      },
    ];

    const profile = aggregateBehaviouralProfile(accountId, events);

    // Verify top creators
    assert(profile.topCreators.length >= 2, 'Should identify top creators');
    assert(
      profile.topCreators[0].channelId === 'ch_veritasium',
      `Top creator should be Veritasium, got ${profile.topCreators[0].channelTitle}`
    );
    assert(
      profile.topCreators[0].engagementScore > profile.topCreators[1].engagementScore,
      'Veritasium must have higher engagement score than 3Blue1Brown'
    );

    // Verify 48-hour interest drift
    // "Technology" was engaged in the last 24h, whereas "Gaming" was only engaged 5 days ago
    assert(
      profile.interestDrift.risingTopics.includes('Technology'),
      `Technology should be recognized as a rising topic, got: ${JSON.stringify(profile.interestDrift.risingTopics)}`
    );
    assert(
      profile.interestDrift.coolingTopics.includes('Gaming'),
      `Gaming should be recognized as a cooling topic, got: ${JSON.stringify(profile.interestDrift.coolingTopics)}`
    );

    console.log('  ✓ Aggregator metrics, creator scores, and 48h interest drift verified.');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 8: Strict Multi-Account Isolation
  // -------------------------------------------------------------------------
  console.log('\nTest 8: Strict multi-account isolation (zero data bleed)...');
  {
    store.clear();
    const accountA = 'user_alpha_42';
    const accountB = 'user_beta_99';

    // Record events for Account A
    recordBehaviouralEvent(accountA, {
      eventType: 'VIDEO_PLAY',
      videoId: 'vid_alpha_exclusive',
      channelId: 'ch_alpha',
      contentType: 'REGULAR',
    });

    // Record events for Account B
    recordBehaviouralEvent(accountB, {
      eventType: 'VIDEO_PLAY',
      videoId: 'vid_beta_exclusive',
      channelId: 'ch_beta',
      contentType: 'REGULAR',
    });

    const eventsA = loadBehaviouralEvents(accountA);
    const eventsB = loadBehaviouralEvents(accountB);

    assert(eventsA.length === 1, 'Account A should have 1 event');
    assert(eventsB.length === 1, 'Account B should have 1 event');
    assert(eventsA[0].videoId === 'vid_alpha_exclusive', 'Account A must only see its own events');
    assert(eventsB[0].videoId === 'vid_beta_exclusive', 'Account B must only see its own events');

    // Pending queues must be strictly isolated
    const pendingA = loadPendingSyncEvents(accountA);
    const pendingB = loadPendingSyncEvents(accountB);
    assert(pendingA.length === 1 && pendingA[0].videoId === 'vid_alpha_exclusive', 'Queue A isolated');
    assert(pendingB.length === 1 && pendingB[0].videoId === 'vid_beta_exclusive', 'Queue B isolated');

    console.log('  ✓ Multi-account storage and pending queue isolation confirmed.');
    passed++;
  }

  console.log('\n===============================================================');
  console.log(`🎉 ALL ${passed}/8 PHASE 5B PERSISTENCE TESTS PASSED CLEANLY!`);
  console.log('===============================================================\n');
}

runBehaviouralPersistenceTests().catch((err) => {
  console.error('\n❌ TEST RUN FAILED:', err);
  process.exit(1);
});
