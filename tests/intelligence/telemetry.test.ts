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

import {
  computeExponentialDecay,
  recordTelemetryEvent,
  loadTelemetryEvents,
  computeTelemetryAffinities,
  getTelemetryStorageKey,
  clearTelemetryEvents,
  TelemetryEvent,
} from '../../src/engine/telemetry';
import { buildUserProfile } from '../../src/engine/interestProfiler';

function runTelemetryTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING BEHAVIOURAL LEARNING TELEMETRY ENGINE AUDIT');
  console.log('===============================================================\n');

  store.clear();

  // Test 1: Exponential Half-Life Decay Calculation
  console.log('Test 1: Exponential decay factor verification...');
  const now = 1700000000000;
  const dayMs = 24 * 60 * 60 * 1000;

  const decayNow = computeExponentialDecay(now, 7, now);
  if (Math.abs(decayNow - 1.0) > 0.0001) throw new Error(`Expected 1.0, got ${decayNow}`);

  const decay7Days = computeExponentialDecay(now - 7 * dayMs, 7, now);
  if (Math.abs(decay7Days - 0.5) > 0.001) throw new Error(`Expected 0.5, got ${decay7Days}`);

  const decay14Days = computeExponentialDecay(now - 14 * dayMs, 7, now);
  if (Math.abs(decay14Days - 0.25) > 0.001) throw new Error(`Expected 0.25, got ${decay14Days}`);

  const decay21Days = computeExponentialDecay(now - 21 * dayMs, 7, now);
  if (Math.abs(decay21Days - 0.125) > 0.001) throw new Error(`Expected 0.125, got ${decay21Days}`);

  const decayFuture = computeExponentialDecay(now + 10000, 7, now);
  if (decayFuture !== 1.0) throw new Error(`Future timestamp must decay to 1.0, got ${decayFuture}`);

  console.log('  ✓ Exponential 7-day half-life decay computed with mathematical precision');

  // Test 2: Account-isolated telemetry storage & buffering
  console.log('\nTest 2: Account namespace isolation and ring-buffer bounds...');
  const keyAlice = getTelemetryStorageKey('user_alice');
  const keyBob = getTelemetryStorageKey('user_bob');
  if (keyAlice !== 'yume_telemetry_user_alice') throw new Error(`Unexpected key: ${keyAlice}`);
  if (keyBob !== 'yume_telemetry_user_bob') throw new Error(`Unexpected key: ${keyBob}`);

  // Alice emits events
  recordTelemetryEvent('user_alice', {
    eventType: 'watch_start',
    videoId: 'vid_alice_1',
    channelId: 'CH_VERITASIUM',
    surface: 'long_form',
  });
  recordTelemetryEvent('user_alice', {
    eventType: 'watch_complete',
    videoId: 'vid_alice_1',
    channelId: 'CH_VERITASIUM',
    surface: 'long_form',
    completionRate: 0.95,
  });

  // Bob's telemetry must be empty
  const bobEvents = loadTelemetryEvents('user_bob');
  if (bobEvents.length !== 0) throw new Error(`Telemetry leak! Bob read Alice's events: ${JSON.stringify(bobEvents)}`);

  const aliceEvents = loadTelemetryEvents('user_alice');
  if (aliceEvents.length !== 2) throw new Error(`Expected 2 events for Alice, got ${aliceEvents.length}`);
  console.log('  ✓ Account-specific telemetry namespaces verified with zero data bleed');

  // Ring buffer test (max 200 events)
  for (let i = 0; i < 210; i++) {
    recordTelemetryEvent('user_alice', {
      eventType: 'watch_progress',
      videoId: `vid_${i}`,
      surface: 'long_form',
      dwellSeconds: 15,
    });
  }
  const boundedEvents = loadTelemetryEvents('user_alice');
  if (boundedEvents.length !== 200) throw new Error(`Buffer exceeded max limit: ${boundedEvents.length}`);
  console.log('  ✓ Ring buffer limits telemetry history to maximum 200 items');

  // Test 3: Behavioural Signal Aggregation & Affinity Modifiers
  console.log('\nTest 3: Telemetry signal aggregation (watch_complete, replay, skip, dwell)...');
  const testEvents: TelemetryEvent[] = [
    // Completed video from Veritasium (Recent: now)
    {
      id: 'e1',
      eventType: 'watch_complete',
      videoId: 'vid_sci_1',
      channelId: 'CH_VERITASIUM',
      category: 'Technology',
      surface: 'long_form',
      completionRate: 0.92,
      timestamp: now,
    },
    // Replay on 3Blue1Brown (Recent: now)
    {
      id: 'e2',
      eventType: 'replay',
      videoId: 'vid_math_1',
      channelId: 'CH_3BLUE1BROWN',
      category: 'Philosophy',
      surface: 'long_form',
      timestamp: now,
    },
    // Skipped video (<10s dwell) on Spam Channel
    {
      id: 'e3',
      eventType: 'skip',
      videoId: 'vid_spam_1',
      channelId: 'CH_SPAM',
      category: 'Cinema',
      surface: 'long_form',
      dwellSeconds: 4,
      timestamp: now,
    },
    // High dwell progress (120s dwell)
    {
      id: 'e4',
      eventType: 'watch_progress',
      videoId: 'vid_doc_1',
      channelId: 'CH_DOCUMENTARY_HEAVEN',
      category: 'Documentary',
      surface: 'long_form',
      dwellSeconds: 120,
      timestamp: now,
    },
  ];

  const affinities = computeTelemetryAffinities(testEvents, now);

  // Veritasium watch_complete: +3.0
  if (Math.abs(affinities.channelAdjustments['CH_VERITASIUM'] - 3.0) > 0.01) {
    throw new Error(`Expected +3.0 for Veritasium, got ${affinities.channelAdjustments['CH_VERITASIUM']}`);
  }

  // 3Blue1Brown replay: +4.0
  if (Math.abs(affinities.channelAdjustments['CH_3BLUE1BROWN'] - 4.0) > 0.01) {
    throw new Error(`Expected +4.0 for 3Blue1Brown, got ${affinities.channelAdjustments['CH_3BLUE1BROWN']}`);
  }

  // Spam channel skip: -1.2
  if (Math.abs(affinities.channelAdjustments['CH_SPAM'] - (-1.2)) > 0.01) {
    throw new Error(`Expected -1.2 for Spam channel, got ${affinities.channelAdjustments['CH_SPAM']}`);
  }

  // Documentary high dwell: (120/180) = ~0.667
  if (affinities.channelAdjustments['CH_DOCUMENTARY_HEAVEN'] <= 0.5) {
    throw new Error(`Expected dwell boost for Documentary channel, got ${affinities.channelAdjustments['CH_DOCUMENTARY_HEAVEN']}`);
  }

  // Category adjustments: Technology +2.0, Philosophy +2.5, Cinema -0.8
  if (affinities.categoryAdjustments['Technology'] < 1.9) throw new Error('Tech boost failed');
  if (affinities.categoryAdjustments['Philosophy'] < 2.4) throw new Error('Philosophy boost failed');
  if (affinities.categoryAdjustments['Cinema'] > -0.7) throw new Error('Cinema penalty failed');

  console.log('  ✓ Affinity modifiers correctly compute positive boosts and negative penalties');

  // Test 4: Dynamic integration into buildUserProfile
  console.log('\nTest 4: Dynamic integration into buildUserProfile...');
  const currentNow = Date.now();
  const currentEvents: TelemetryEvent[] = [
    {
      id: 'ce1',
      eventType: 'watch_complete',
      videoId: 'vid_sci_1',
      channelId: 'CH_VERITASIUM',
      category: 'Technology',
      surface: 'long_form',
      completionRate: 0.92,
      timestamp: currentNow,
    },
    {
      id: 'ce2',
      eventType: 'replay',
      videoId: 'vid_math_1',
      channelId: 'CH_3BLUE1BROWN',
      category: 'Philosophy',
      surface: 'long_form',
      timestamp: currentNow,
    },
  ];

  const userProfile = buildUserProfile({
    accountId: 'user_alice',
    history: [],
    savedVideos: [],
    feedback: {
      notInterestedVideos: [],
      hiddenChannels: [],
      boostedKeywords: [],
      moreLikeThisVideos: [],
    },
    telemetryEvents: currentEvents,
  });

  if ((userProfile.channelAffinity['CH_VERITASIUM'] || 0) < 3.0) {
    throw new Error(`UserProfile missing telemetry boost for Veritasium: ${userProfile.channelAffinity['CH_VERITASIUM']}`);
  }
  if ((userProfile.channelAffinity['CH_3BLUE1BROWN'] || 0) < 4.0) {
    throw new Error(`UserProfile missing telemetry boost for 3Blue1Brown: ${userProfile.channelAffinity['CH_3BLUE1BROWN']}`);
  }
  if ((userProfile.categoryWeights['Technology'] || 0) < 2.9) { // 1.0 base + 2.0 boost
    throw new Error(`UserProfile missing category boost for Technology: ${userProfile.categoryWeights['Technology']}`);
  }
  console.log('  ✓ buildUserProfile seamlessly incorporates telemetry-derived behavioral affinities');

  console.log('\n===============================================================');
  console.log('🎉 ALL TELEMETRY & BEHAVIOURAL LEARNING TESTS PASSED CLEANLY');
  console.log('===============================================================\n');
}

runTelemetryTests();
