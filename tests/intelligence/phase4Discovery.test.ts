import { generateRecommendationFeed } from '../../src/engine/feedGenerator';
import { UserInterestProfile, RecommendationFeedback } from '../../src/engine/types';
import { Video, WatchHistoryItem } from '../../src/types';
import { decodeHtmlEntities } from '../../src/utils/text';
import { normalizeThumbnailUrl, FALLBACK_THUMBNAIL_SVG } from '../../src/utils/media';
import { isEligibleHomeFeedVideo, isVerifiedShort } from '../../src/engine/contentClassifier';

console.log('===============================================================');
console.log('🧪 RUNNING YUME PHASE 4: PERSONALIZED DISCOVERY ENGINE TESTS');
console.log('===============================================================');

let passed = 0;
let failed = 0;

function assert(condition: boolean, msg: string) {
  if (condition) {
    console.log(`  ✓ ${msg}`);
    passed++;
  } else {
    console.error(`  ✗ FAILED: ${msg}`);
    failed++;
  }
}

// ---------------------------------------------------------------------------
// TEST 1: HTML Entity Decoding Verification
// ---------------------------------------------------------------------------
console.log('\nTest 1: Universal HTML entity decoding verification...');
const rawTitle1 = 'Billie Eilish - &quot;WILDFLOWER&quot; &amp; &#39;Birds of a Feather&#39;';
const decoded1 = decodeHtmlEntities(rawTitle1);
assert(decoded1 === `Billie Eilish - "WILDFLOWER" & 'Birds of a Feather'`, `Decoded complex title: "${decoded1}"`);

const rawChannel = 'Kurzgesagt &#8211; In a Nutshell &amp; Co.';
const decodedChannel = decodeHtmlEntities(rawChannel);
assert(decodedChannel.includes('In a Nutshell & Co.'), `Decoded channel name: "${decodedChannel}"`);

// ---------------------------------------------------------------------------
// TEST 2: Thumbnail Normalization & Fallbacks
// ---------------------------------------------------------------------------
console.log('\nTest 2: Thumbnail normalization & resolution fallbacks...');
const protoRelative = '//yt3.ggpht.com/channel-avatar.jpg';
const normalized = normalizeThumbnailUrl(protoRelative);
assert(normalized.startsWith('https://yt3.ggpht.com/'), 'Protocol-relative URL normalized to HTTPS');

const emptyThumb = normalizeThumbnailUrl('', 'vid_123');
assert(emptyThumb === 'https://i.ytimg.com/vi/vid_123/hqdefault.jpg', 'Missing thumbnail falls back to hqdefault');

const completelyEmpty = normalizeThumbnailUrl('');
assert(completelyEmpty === FALLBACK_THUMBNAIL_SVG, 'Completely missing thumbnail returns SVG fallback');

// ---------------------------------------------------------------------------
// TEST 3: Strict Shorts Exclusion from Home Feed
// ---------------------------------------------------------------------------
console.log('\nTest 3: Home feed content integrity (1:06, 1:09 and Shorts exclusion)...');
const short106: Video = {
  id: 'v_106',
  title: 'Awesome trick shot #shorts',
  description: '',
  thumbnailUrl: '',
  channelId: 'ch1',
  channelTitle: 'TrickShots',
  publishedAt: '',
  durationSeconds: 66,
  duration: '1:06',
};
assert(!isEligibleHomeFeedVideo(short106), '1:06 video with #shorts rejected from Home feed');

const short109: Video = {
  id: 'v_109',
  title: 'Viral dance clip',
  description: 'Watch till the end! #shorts',
  thumbnailUrl: '',
  channelId: 'ch2',
  channelTitle: 'Dancer',
  publishedAt: '',
  durationSeconds: 69,
  duration: '1:09',
};
assert(!isEligibleHomeFeedVideo(short109), '1:09 video with #shorts in description rejected from Home feed');

const longLecture: Video = {
  id: 'v_lecture',
  title: 'Essence of Linear Algebra',
  description: 'A 20 minute exploration of eigenvalues',
  thumbnailUrl: '',
  channelId: 'ch_math',
  channelTitle: '3Blue1Brown',
  publishedAt: '',
  durationSeconds: 1200,
  duration: '20:00',
  contentKind: 'long_form',
};
assert(isEligibleHomeFeedVideo(longLecture), '20-minute lecture accepted in Home feed');

// ---------------------------------------------------------------------------
// TEST 4: Multi-Stream Personalized Recommendation Feed Generation
// ---------------------------------------------------------------------------
console.log('\nTest 4: Candidate stream distribution & Subscriptions non-domination...');

const mockProfile: UserInterestProfile = {
  accountId: 'test_user_42',
  categoryWeights: {
    Architecture: 2.2,
    Technology: 1.8,
    Design: 1.4,
    Cinema: 1.0,
    Music: 1.0,
  },
  channelAffinity: {
    'ch_fav_creator': 4.0,
  },
  watchedVideoIds: new Set(['watched_1']),
  savedVideoIds: new Set(['saved_1']),
  subscribedChannelIds: new Set(['sub_ch_1', 'sub_ch_2']),
  notInterestedVideoIds: new Set(),
  hiddenChannelIds: new Set(),
  boostedKeywords: new Set(['brutalism', 'neural network']),
  lastUpdated: Date.now(),
};

const mockHistory: WatchHistoryItem[] = [
  {
    ...longLecture,
    watchedAt: Date.now() - 3600000,
    progress: 150,
  },
];

async function runFeedGenerationTest() {
  const feed = await generateRecommendationFeed({
    profile: mockProfile,
    history: mockHistory,
    savedVideos: [],
    isAuthenticated: true,
  });

  assert(Array.isArray(feed.forYou) && feed.forYou.length > 0, `For You generated ${feed.forYou.length} recommendations`);
  assert(Array.isArray(feed.discoverNew), 'Discover Something New generated shelf');
  assert(feed.continueWatching.length === 1, 'Continue Watching captured in-progress lecture');

  // Verify candidate distribution diagnostics
  assert(Boolean(feed.distribution), 'Candidate distribution diagnostics present');
  if (feed.distribution) {
    console.log('  [Candidate Distribution Diagnostics]', feed.distribution);
    assert(feed.distribution.totalCandidatesCount > 0, `Total candidate pool size: ${feed.distribution.totalCandidatesCount}`);
    assert(
      feed.distribution.subscriptionCandidatesCount <= feed.distribution.totalCandidatesCount,
      'Subscriptions do NOT exceed total candidate pool'
    );
  }

  // Verify zero cross-shelf bleed
  const seen = new Set<string>();
  let hasCrossShelfDupes = false;
  for (const v of feed.continueWatching) seen.add(v.id);
  for (const v of feed.forYou) {
    if (seen.has(v.id)) hasCrossShelfDupes = true;
    seen.add(v.id);
  }
  for (const v of feed.fromSubscriptions) {
    if (seen.has(v.id)) hasCrossShelfDupes = true;
    seen.add(v.id);
  }
  for (const v of feed.discoverNew) {
    if (seen.has(v.id)) hasCrossShelfDupes = true;
    seen.add(v.id);
  }
  assert(!hasCrossShelfDupes, 'Zero cross-shelf duplicates across all Home shelves');
}

runFeedGenerationTest()
  .then(() => {
    console.log('\n===============================================================');
    console.log(`TOTAL CHECKS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
    console.log('===============================================================');

    if (failed > 0) {
      process.exit(1);
    } else {
      console.log('🎉 ALL PHASE 4 DISCOVERY TESTS PASSED CLEANLY');
      process.exit(0);
    }
  })
  .catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
  });

