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
  buildShortsProfile, 
  loadShortsHistory, 
  saveShortsHistory, 
  toggleShortLike, 
  loadShortsLiked, 
  ShortsWatchItem 
} from '../../src/engine/shortsProfiler';
import { scoreShort, rankShorts } from '../../src/engine/shortsScorer';
import { buildUserProfile } from '../../src/engine/interestProfiler';
import { Video, WatchHistoryItem } from '../../src/types';

function runShortsEcosystemTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING INDEPENDENT SHORTS ECOSYSTEM & ISOLATION AUDIT');
  console.log('===============================================================\n');

  store.clear();

  // Test 1: Cross-profile recommendation isolation
  console.log('Test 1: Cross-profile recommendation isolation verification...');
  const accountId = 'user_charlie';

  const shortCreatorVideo: Video = {
    id: 'short_fast_1',
    title: '30s Quick Cinema Hack',
    channelId: 'CH_SHORT_VIRAL',
    channelTitle: 'Viral Short Creator',
    thumbnailUrl: 'https://example.com/s1.jpg',
    publishedAt: '2026-03-01T00:00:00Z',
    durationSeconds: 30,
    contentKind: 'short',
  };

  // User interacts with a Short (watches 3 times, likes it)
  const shortHistoryItem: ShortsWatchItem = {
    ...shortCreatorVideo,
    watchedAt: Date.now(),
    dwellSeconds: 90,
    loopCount: 3,
  };

  saveShortsHistory(accountId, [shortHistoryItem]);
  toggleShortLike(accountId, shortCreatorVideo.id);

  // Build Shorts profile
  const shortsProfile = buildShortsProfile({
    accountId,
    history: loadShortsHistory(accountId),
    likedIds: loadShortsLiked(accountId),
  });

  // Verify Shorts profile recognized the interaction
  if (!shortsProfile.watchedShortIds.has(shortCreatorVideo.id)) {
    throw new Error('Shorts profile failed to record watched short');
  }
  if (!shortsProfile.likedShortIds.has(shortCreatorVideo.id)) {
    throw new Error('Shorts profile failed to record liked short');
  }
  if ((shortsProfile.channelAffinity['CH_SHORT_VIRAL'] || 0) <= 0) {
    throw new Error('Shorts profile failed to build affinity for short creator');
  }
  console.log('  ✓ Shorts profile successfully captured vertical loop & like signals');

  // Build Long-form profile for the SAME user
  const longFormProfile = buildUserProfile({
    accountId,
    history: [], // empty long-form history
    savedVideos: [],
    feedback: {
      notInterestedVideos: [],
      hiddenChannels: [],
      boostedKeywords: [],
      moreLikeThisVideos: [],
    },
  });

  // Long-form profile MUST NOT have CH_SHORT_VIRAL affinity or watched IDs!
  if (longFormProfile.channelAffinity['CH_SHORT_VIRAL']) {
    throw new Error(`Cross-profile pollution! Long-form profile acquired Short creator affinity: ${longFormProfile.channelAffinity['CH_SHORT_VIRAL']}`);
  }
  if (longFormProfile.watchedVideoIds.has(shortCreatorVideo.id)) {
    throw new Error('Cross-profile pollution! Long-form profile contains short video ID');
  }
  console.log('  ✓ STRICT ISOLATION CONFIRMED: Shorts interaction caused zero bleed into long-form profile');

  // Test 2: Reverse isolation: Long-form interactions cannot contaminate Shorts profile
  console.log('\nTest 2: Reverse isolation verification (Long-form -> Shorts)...');
  const longFormVideo: WatchHistoryItem = {
    id: 'long_doc_1',
    title: '3-Hour Deep Philosophy Lecture',
    channelId: 'CH_DEEP_LECTURE',
    channelTitle: 'Deep Philosophy',
    thumbnailUrl: 'https://example.com/l1.jpg',
    publishedAt: '2026-01-01T00:00:00Z',
    watchedAt: Date.now(),
    durationSeconds: 10800,
    contentKind: 'long_form',
  };

  const updatedLongProfile = buildUserProfile({
    accountId,
    history: [longFormVideo],
    savedVideos: [],
    feedback: {
      notInterestedVideos: [],
      hiddenChannels: [],
      boostedKeywords: [],
      moreLikeThisVideos: [],
    },
  });

  if (!updatedLongProfile.channelAffinity['CH_DEEP_LECTURE']) {
    throw new Error('Long-form profile missing lecture channel affinity');
  }

  // Re-check Shorts profile: MUST NOT contain CH_DEEP_LECTURE
  const cleanShortsProfile = buildShortsProfile({ accountId });
  if (cleanShortsProfile.channelAffinity['CH_DEEP_LECTURE']) {
    throw new Error('Reverse pollution! Shorts profile acquired long-form lecture affinity');
  }
  console.log('  ✓ STRICT ISOLATION CONFIRMED: Long-form lecture caused zero bleed into Shorts profile');

  // Test 3: Dedicated Shorts Scorer & Ranking
  console.log('\nTest 3: Dedicated Shorts Scorer & Candidate Ranking...');
  const candidate1: Video = {
    id: 'c1_fresh',
    title: 'Brand New Viral Cinema Short',
    channelId: 'CH_SHORT_VIRAL',
    channelTitle: 'Viral Short Creator',
    thumbnailUrl: 'https://example.com/c1.jpg',
    publishedAt: '2026-03-05T00:00:00Z',
    durationSeconds: 25,
    contentKind: 'short',
  };

  const candidate2_watched: Video = {
    id: 'short_fast_1', // already watched and liked
    title: '30s Quick Cinema Hack',
    channelId: 'CH_SHORT_VIRAL',
    channelTitle: 'Viral Short Creator',
    thumbnailUrl: 'https://example.com/s1.jpg',
    publishedAt: '2026-03-01T00:00:00Z',
    durationSeconds: 30,
    contentKind: 'short',
  };

  const candidate3_unknown: Video = {
    id: 'c3_unknown',
    title: 'Random Unseen Short',
    channelId: 'CH_UNKNOWN',
    channelTitle: 'Unknown Creator',
    thumbnailUrl: 'https://example.com/c3.jpg',
    publishedAt: '2026-03-04T00:00:00Z',
    durationSeconds: 40,
    contentKind: 'short',
  };

  const score1 = scoreShort(candidate1, shortsProfile);
  const score2 = scoreShort(candidate2_watched, shortsProfile);
  const score3 = scoreShort(candidate3_unknown, shortsProfile);

  // Fresh short from favorite creator must score higher than unknown creator
  if (score1.score <= score3.score) {
    throw new Error(`Expected candidate 1 (${score1.score}) > candidate 3 (${score3.score})`);
  }

  const ranked = rankShorts([candidate2_watched, candidate3_unknown, candidate1], shortsProfile);
  if (ranked[0].id !== candidate1.id) {
    throw new Error(`Expected fresh affinity short at rank 0, got: ${ranked[0].id}`);
  }
  console.log('  ✓ Shorts ranking prioritizes fresh videos from high-affinity vertical creators');

  // Test 4: Account Isolation for Shorts
  console.log('\nTest 4: Account namespace isolation for Shorts...');
  const bobShortsHistory = loadShortsHistory('user_bob');
  const bobShortsLiked = loadShortsLiked('user_bob');
  if (bobShortsHistory.length !== 0 || bobShortsLiked.length !== 0) {
    throw new Error('Data leakage! Bob inherited Charlie\'s shorts history or likes');
  }
  console.log('  ✓ Shorts history and likes partitioned by account namespace');

  console.log('\n===============================================================');
  console.log('🎉 ALL INDEPENDENT SHORTS ECOSYSTEM TESTS PASSED CLEANLY');
  console.log('===============================================================\n');
}

runShortsEcosystemTests();

