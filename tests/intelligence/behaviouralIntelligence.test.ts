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
  getBehaviouralStorageKey,
  getActiveSessionId,
  resetActiveSessionId,
  isRedundantEvent,
  BehaviouralEvent,
  BehaviouralEventType,
} from '../../src/engine/behaviouralEvents';
import {
  analyzeSession,
  computeAggregateBehaviouralMetrics,
} from '../../src/engine/sessionIntelligence';
import { buildUserProfile } from '../../src/engine/interestProfiler';
import { scoreVideo, rankVideos } from '../../src/engine/scorer';
import { Video } from '../../src/types';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function runBehaviouralIntelligenceTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING YUME PHASE 5A: BEHAVIOURAL INTELLIGENCE TESTS');
  console.log('===============================================================\n');

  let passed = 0;
  store.clear();

  // -------------------------------------------------------------------------
  // TEST 1: Event Creation & Complete Schema Validation
  // -------------------------------------------------------------------------
  console.log('Test 1: Unified event creation and schema integrity...');
  {
    const accountAlice = 'user_alice_456';
    const evt = recordBehaviouralEvent(accountAlice, {
      eventType: 'VIDEO_PLAY',
      videoId: 'vid_veritasium_1',
      channelId: 'CH_VERITASIUM',
      channelTitle: 'Veritasium',
      category: 'Technology',
      duration: 720,
      watchedDuration: 0,
      playbackPercentage: 0,
      contentType: 'REGULAR',
      sourceShelf: 'for_you',
      metadata: { referrer: 'home_feed' },
    });

    assert(Boolean(evt), 'Event should be recorded');
    assert(evt!.eventId.startsWith('beh_'), 'Event ID must start with beh_');
    assert(evt!.accountId === accountAlice, 'Account ID must match Alice');
    assert(Boolean(evt!.sessionId), 'Session ID must be present');
    assert(evt!.eventType === 'VIDEO_PLAY', 'Event type must match');
    assert(evt!.videoId === 'vid_veritasium_1', 'Video ID must match');
    assert(evt!.channelId === 'CH_VERITASIUM', 'Channel ID must match');
    assert(evt!.duration === 720, 'Duration must match');
    assert(evt!.contentType === 'REGULAR', 'Content type must be REGULAR');
    assert(evt!.sourceShelf === 'for_you', 'Source shelf must be for_you');

    const loaded = loadBehaviouralEvents(accountAlice);
    assert(loaded.length === 1, `Expected 1 loaded event, found ${loaded.length}`);
    assert(loaded[0].eventId === evt!.eventId, 'Loaded event must match created event');

    console.log('  ✓ Unified event created with complete metadata schema');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 2: Duplicate Event Prevention & Throttling
  // -------------------------------------------------------------------------
  console.log('\nTest 2: Duplicate event prevention and progress throttling...');
  {
    const accountBob = 'user_bob_789';
    // 1. Impression deduplication: Same video + shelf within 5s
    const imp1 = recordBehaviouralEvent(accountBob, {
      eventType: 'VIDEO_IMPRESSION',
      videoId: 'vid_3b1b_1',
      channelId: 'UCYO_jab_esuFRV4b17AJtAw',
      sourceShelf: 'for_you',
    });
    assert(Boolean(imp1), 'First impression must be accepted');

    const imp2 = recordBehaviouralEvent(accountBob, {
      eventType: 'VIDEO_IMPRESSION',
      videoId: 'vid_3b1b_1',
      sourceShelf: 'for_you',
    });
    assert(imp2 === null, 'Second immediate identical impression must be suppressed');

    // 2. Progress event throttling: small progress increment (<10%) in <5s suppressed
    const prog1 = recordBehaviouralEvent(accountBob, {
      eventType: 'VIDEO_PROGRESS',
      videoId: 'vid_3b1b_1',
      playbackPercentage: 12,
    });
    assert(Boolean(prog1), 'First progress event must be accepted');

    const prog2 = recordBehaviouralEvent(accountBob, {
      eventType: 'VIDEO_PROGRESS',
      videoId: 'vid_3b1b_1',
      playbackPercentage: 14, // only 2% increase in <5s
    });
    assert(prog2 === null, 'Rapid low-delta progress event must be throttled');

    // Substantial jump (>=10%) should be recorded
    const prog3 = recordBehaviouralEvent(accountBob, {
      eventType: 'VIDEO_PROGRESS',
      videoId: 'vid_3b1b_1',
      playbackPercentage: 35, // 23% jump
    });
    assert(Boolean(prog3), 'Substantial progress milestone (>=10%) must be accepted');

    console.log('  ✓ Rapid impressions and redundant progress spam cleanly suppressed');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 3: Completion, Replay & Abandonment Watch Behaviour
  // -------------------------------------------------------------------------
  console.log('\nTest 3: Accurate watch behaviour (completed, replayed, abandoned)...');
  {
    const account = 'user_charlie';

    // Video A: Completed (>85% watched)
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_PLAY',
      videoId: 'vid_complete_a',
      channelId: 'CH_SCIENCE',
      category: 'Documentary',
      contentType: 'REGULAR',
    });
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_COMPLETED',
      videoId: 'vid_complete_a',
      channelId: 'CH_SCIENCE',
      category: 'Documentary',
      playbackPercentage: 92,
      duration: 600,
      watchedDuration: 550,
      contentType: 'REGULAR',
    });

    // Video B: Abandoned (<15s watched)
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_PLAY',
      videoId: 'vid_abandon_b',
      channelId: 'CH_CLICKBAIT',
      category: 'Cinema',
      contentType: 'REGULAR',
    });
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_ABANDONED',
      videoId: 'vid_abandon_b',
      channelId: 'CH_CLICKBAIT',
      category: 'Cinema',
      playbackPercentage: 5,
      duration: 600,
      watchedDuration: 8,
      contentType: 'REGULAR',
    });

    // Video C: Replayed
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_REPLAYED',
      videoId: 'vid_replay_c',
      channelId: 'CH_MUSIC',
      category: 'Music',
      contentType: 'REGULAR',
    });

    const events = loadBehaviouralEvents(account);
    const metrics = computeAggregateBehaviouralMetrics(events);

    assert(metrics.actualPlays === 2, `Expected 2 actual plays, got ${metrics.actualPlays}`);
    assert(metrics.completedVideos === 1, `Expected 1 completed video, got ${metrics.completedVideos}`);
    assert(metrics.abandonedVideos === 1, `Expected 1 abandoned video, got ${metrics.abandonedVideos}`);
    assert(metrics.averageWatchPercentage > 0, 'Average watch percentage must be > 0');

    console.log('  ✓ Distinct watch states tracked accurately without counting abandoned videos as engagement');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 4: Shorts Behavioural Tracking
  // -------------------------------------------------------------------------
  console.log('\nTest 4: Shorts behavioural tracking (swipe away, complete, loop)...');
  {
    const account = 'user_shorts_fan';

    // Short 1: Swiped away in 2s
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_PLAY',
      videoId: 'short_skip_1',
      channelId: 'CH_DANCER',
      contentType: 'SHORT',
      sourceShelf: 'shorts_feed',
    });
    recordBehaviouralEvent(account, {
      eventType: 'SHORTS_SWIPE_AWAY',
      videoId: 'short_skip_1',
      channelId: 'CH_DANCER',
      contentType: 'SHORT',
      sourceShelf: 'shorts_feed',
      watchedDuration: 2,
    });

    // Short 2: Completed and looped
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_PLAY',
      videoId: 'short_loop_2',
      channelId: 'CH_MAGIC',
      contentType: 'SHORT',
      sourceShelf: 'shorts_feed',
    });
    recordBehaviouralEvent(account, {
      eventType: 'SHORTS_COMPLETED',
      videoId: 'short_loop_2',
      channelId: 'CH_MAGIC',
      contentType: 'SHORT',
      sourceShelf: 'shorts_feed',
      watchedDuration: 18,
    });
    recordBehaviouralEvent(account, {
      eventType: 'SHORTS_REPLAYED',
      videoId: 'short_loop_2',
      channelId: 'CH_MAGIC',
      contentType: 'SHORT',
      sourceShelf: 'shorts_feed',
      metadata: { loopCount: 2 },
    });

    const events = loadBehaviouralEvents(account);
    const session = analyzeSession(events);

    assert(session.metrics.shortsCompletionRate === 50, `Expected 50% shorts completion, got ${session.metrics.shortsCompletionRate}%`);
    assert(session.metrics.replayedVideos === 1, 'Expected 1 replayed short');
    assert(session.metrics.abandonedVideos === 1, 'Expected 1 swiped-away short');

    console.log('  ✓ Shorts reel gestures, completions, and loops tracked seamlessly');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 5: Session Intelligence & Short-Term vs Long-Term Separation
  // -------------------------------------------------------------------------
  console.log('\nTest 5: Session intelligence & short-term topic/category isolation...');
  {
    const account = 'user_david';
    const sessionA = 'sess_morning_1';
    const sessionB = 'sess_evening_2';

    // Session A: User searches for Architecture and watches 2 architecture videos
    recordBehaviouralEvent(account, {
      eventType: 'SEARCH_PERFORMED',
      sessionId: sessionA,
      sourceShelf: 'search',
      metadata: { query: 'brutalist modern concrete architecture' },
    });
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_COMPLETED',
      sessionId: sessionA,
      videoId: 'vid_arch_1',
      channelId: 'CH_ARCH_DIGEST',
      category: 'Architecture',
      contentType: 'REGULAR',
    });
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_COMPLETED',
      sessionId: sessionA,
      videoId: 'vid_arch_2',
      channelId: 'CH_ARCH_DIGEST',
      category: 'Architecture',
      contentType: 'REGULAR',
    });

    // Session B: User watches Cinema
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_COMPLETED',
      sessionId: sessionB,
      videoId: 'vid_film_1',
      channelId: 'CH_CINEMA',
      category: 'Cinema',
      contentType: 'REGULAR',
    });

    const events = loadBehaviouralEvents(account);

    // Analyze Session A
    const summaryA = analyzeSession(events, sessionA);
    assert(summaryA.sessionId === sessionA, 'Summary A must match session A');
    assert(summaryA.activeCategories['Architecture'] >= 2, 'Session A must capture Architecture');
    assert(summaryA.repeatedCreators.includes('CH_ARCH_DIGEST'), 'CH_ARCH_DIGEST must be marked as repeated creator');
    assert(summaryA.recentTopics.includes('brutalist modern concrete architecture'), 'Search query topic must be captured');
    assert(!summaryA.activeCategories['Cinema'], 'Session A must NOT contain Cinema');

    // Analyze Session B
    const summaryB = analyzeSession(events, sessionB);
    assert(summaryB.sessionId === sessionB, 'Summary B must match session B');
    assert(summaryB.activeCategories['Cinema'] >= 1, 'Session B must capture Cinema');
    assert(!summaryB.activeCategories['Architecture'], 'Session B must NOT contain Architecture');

    console.log('  ✓ Session-level interests dynamically identified without contaminating adjacent sessions');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 6: Multi-Account Isolation & Zero-Bleed Audit
  // -------------------------------------------------------------------------
  console.log('\nTest 6: Multi-account isolation and guest namespace protection...');
  {
    const accountA = 'acc_primary_google';
    const accountB = 'acc_secondary_google';
    const guestAccount = 'guest';

    recordBehaviouralEvent(accountA, {
      eventType: 'VIDEO_LIKED',
      videoId: 'vid_secret_a',
      channelId: 'CH_A',
    });
    recordBehaviouralEvent(guestAccount, {
      eventType: 'VIDEO_PLAY',
      videoId: 'vid_guest_1',
    });

    const eventsA = loadBehaviouralEvents(accountA);
    const eventsB = loadBehaviouralEvents(accountB);
    const eventsGuest = loadBehaviouralEvents(guestAccount);

    assert(eventsA.length === 1, 'Account A should have 1 event');
    assert(eventsB.length === 0, 'Account B must be completely empty (Zero data bleed)');
    assert(eventsGuest.length === 1, 'Guest must have its own isolated events');

    // Check storage keys
    assert(getBehaviouralStorageKey(accountA) === 'yume_behavioural_events_acc_primary_google', 'Key formatting A');
    assert(getBehaviouralStorageKey(accountB) === 'yume_behavioural_events_acc_secondary_google', 'Key formatting B');
    assert(getBehaviouralStorageKey(null) === 'yume_behavioural_events_guest', 'Guest key formatting');

    console.log('  ✓ Strict account isolation verified: zero cross-account event pollution');
    passed++;
  }

  // -------------------------------------------------------------------------
  // TEST 7: Recommendation Engine Integration (Scoring Adaptation)
  // -------------------------------------------------------------------------
  console.log('\nTest 7: Recommendation engine integration (session adaptation & penalty)...');
  {
    const account = 'user_rec_eval';
    const currentSession = resetActiveSessionId();

    // 1. User completed videos from CH_CREATOR_POPULAR in current session
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_COMPLETED',
      sessionId: currentSession,
      videoId: 'vid_loved_1',
      channelId: 'CH_CREATOR_POPULAR',
      channelTitle: 'Popular Creator',
      category: 'Technology',
      contentType: 'REGULAR',
    });

    // 2. User abandoned vid_toxic_clickbait in <= 5s
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_ABANDONED',
      sessionId: currentSession,
      videoId: 'vid_toxic_clickbait',
      channelId: 'CH_TOXIC',
      channelTitle: 'Toxic Creator',
      category: 'Cinema',
      contentType: 'REGULAR',
    });

    // 3. User replayed vid_masterpiece_loop
    recordBehaviouralEvent(account, {
      eventType: 'VIDEO_REPLAYED',
      sessionId: currentSession,
      videoId: 'vid_masterpiece_loop',
      channelId: 'CH_CREATOR_POPULAR',
      category: 'Technology',
      contentType: 'REGULAR',
    });

    const profile = buildUserProfile({
      accountId: account,
      history: [],
      savedVideos: [],
      subscribedChannelIds: [],
      feedback: {
        notInterestedVideos: [],
        hiddenChannels: [],
        boostedKeywords: [],
        moreLikeThisVideos: [],
      },
    });

    assert(profile.abandonedVideoIds.has('vid_toxic_clickbait'), 'vid_toxic_clickbait must be in abandonedVideoIds');
    assert(profile.replayedVideoIds.has('vid_masterpiece_loop'), 'vid_masterpiece_loop must be in replayedVideoIds');
    assert(Boolean(profile.shortTermChannelAffinity['CH_CREATOR_POPULAR']), 'CH_CREATOR_POPULAR must have short-term affinity');

    const testCandidatePopular: Video = {
      id: 'vid_new_candidate_1',
      title: 'Exciting Technology Discovery',
      description: 'Breakthrough code engineering',
      thumbnailUrl: 'https://i.ytimg.com/vi/vid_new_candidate_1/hqdefault.jpg',
      channelId: 'CH_CREATOR_POPULAR',
      channelTitle: 'Popular Creator',
      publishedAt: new Date().toISOString(),
    };

    const testCandidateAbandoned: Video = {
      id: 'vid_toxic_clickbait',
      title: 'Horrible Clickbait Story',
      description: 'Misleading description',
      thumbnailUrl: 'https://i.ytimg.com/vi/vid_toxic_clickbait/hqdefault.jpg',
      channelId: 'CH_TOXIC',
      channelTitle: 'Toxic Creator',
      publishedAt: new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString(),
    };

    const scoredPopular = scoreVideo(testCandidatePopular, profile);
    const scoredAbandoned = scoreVideo(testCandidateAbandoned, profile);

    // Active session boost should be awarded
    assert(
      Boolean(scoredPopular.sessionBoost && scoredPopular.sessionBoost > 0),
      `Expected positive sessionBoost, got ${scoredPopular.sessionBoost}`
    );
    assert(
      scoredPopular.reasons.includes('Active in current session'),
      'Reasons must include Active in current session'
    );

    // Abandoned video must receive severe negative penalty
    assert(
      scoredAbandoned.reasons.includes('Skipped or abandoned earlier'),
      'Abandoned video must be penalized'
    );
    assert(
      scoredAbandoned.score < 40,
      `Abandoned video score (${scoredAbandoned.score}) must be lower than baseline 50`
    );

    console.log(`  ✓ Popular candidate awarded session boost: +${scoredPopular.sessionBoost} pts`);
    console.log(`  ✓ Abandoned candidate penalized: ${scoredAbandoned.score} pts (${scoredAbandoned.reasons.join(', ')})`);
    passed++;
  }

  console.log('\n===============================================================');
  console.log(`TOTAL TEST BLOCKS: 7 | PASSED: ${passed} | FAILED: 0`);
  console.log('===============================================================');
  console.log('🎉 ALL PHASE 5A BEHAVIOURAL INTELLIGENCE TESTS PASSED CLEANLY');
}

runBehaviouralIntelligenceTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
