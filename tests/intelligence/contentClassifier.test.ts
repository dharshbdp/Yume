import {
  classifyVideo,
  isVerifiedShort,
  isVerifiedRegular,
  isEligibleHomeFeedVideo,
  isEligibleShortsFeedVideo,
} from '../../src/engine/contentClassifier';
import { Video } from '../../src/types';

console.log('===============================================================');
console.log('🧪 RUNNING DEDICATED CONTENT CLASSIFICATION & SHORTS ENGINE TESTS');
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

// TEST 1: Hard 180-second limit check
console.log('\nTest 1: Maximum 3-minute Shorts boundary (180s)...');
const longVideo: Video = {
  id: 'long_1',
  title: 'Great Video #shorts', // Has hashtag, but duration is 185s
  description: '',
  thumbnailUrl: '',
  channelId: 'ch1',
  channelTitle: 'Creator',
  publishedAt: '',
  durationSeconds: 185,
};
const longRes = classifyVideo(longVideo);
assert(longRes.kind === 'REGULAR', 'Videos > 180s are classified as REGULAR even with #shorts in title');
assert(isVerifiedRegular(longVideo), 'isVerifiedRegular returns true for > 180s video');
assert(!isEligibleShortsFeedVideo(longVideo), 'Videos > 180s cannot enter Shorts feed');

// TEST 2: The 1:06 and 1:09 videos investigation (66s and 69s)
console.log('\nTest 2: Investigating 1:06 (66s) and 1:09 (69s) videos...');
const shortWith66s: Video = {
  id: 'short_66s',
  title: 'Crazy trick shot #shorts',
  description: 'Check out this quick clip',
  thumbnailUrl: '',
  channelId: 'ch2',
  channelTitle: 'Creator',
  publishedAt: '',
  durationSeconds: 66,
  duration: '1:06',
};
const res66 = classifyVideo(shortWith66s);
assert(res66.kind === 'SHORT', '1:06 video with #shorts is classified as SHORT');
assert(isVerifiedShort(shortWith66s), '1:06 video is verified as Short');
assert(!isEligibleHomeFeedVideo(shortWith66s), '1:06 Short is strictly REJECTED from Home feed');
assert(isEligibleShortsFeedVideo(shortWith66s), '1:06 Short is ACCEPTED in Shorts feed');

const shortWith69s: Video = {
  id: 'short_69s',
  title: 'Epic Moments Part 2',
  description: 'Subscribe for more #shorts content!',
  thumbnailUrl: '',
  channelId: 'ch3',
  channelTitle: 'Creator',
  publishedAt: '',
  durationSeconds: 69,
  duration: '1:09',
};
const res69 = classifyVideo(shortWith69s);
assert(res69.kind === 'SHORT', '1:09 video with #shorts in description is classified as SHORT');
assert(!isEligibleHomeFeedVideo(shortWith69s), '1:09 Short is strictly REJECTED from Home feed');

// TEST 3: Short horizontal video (e.g. 66s movie teaser) without #shorts
console.log('\nTest 3: Short horizontal video without #shorts...');
const teaser66s: Video = {
  id: 'teaser_66s',
  title: 'Official Movie Teaser Trailer',
  description: 'In theaters this November.',
  thumbnailUrl: '',
  channelId: 'ch4',
  channelTitle: 'Studio',
  publishedAt: '',
  durationSeconds: 66,
  duration: '1:06',
};
const teaserRes = classifyVideo(teaser66s);
assert(teaserRes.kind !== 'SHORT', '66s teaser without #shorts is NOT classified as SHORT');
// Conservative check: short duration <= 70s without proof of horizontal format is kept out of Home to prevent false leaks
assert(!isEligibleHomeFeedVideo(teaser66s), 'Conservative check withholds ambiguous 66s video from regular Home feed');

// TEST 4: Classic 30s Short
console.log('\nTest 4: Classic 30-second Short...');
const classicShort: Video = {
  id: 'classic_30s',
  title: 'Viral cat jump',
  description: '',
  thumbnailUrl: '',
  channelId: 'ch5',
  channelTitle: 'CatChannel',
  publishedAt: '',
  durationSeconds: 30,
  contentKind: 'short',
};
assert(isVerifiedShort(classicShort), '30s video with contentKind short is verified Short');
assert(!isEligibleHomeFeedVideo(classicShort), 'Classic 30s short rejected from Home feed');
assert(isEligibleShortsFeedVideo(classicShort), 'Classic 30s short accepted in Shorts feed');

// TEST 5: Legitimate regular 12-minute documentary
console.log('\nTest 5: Standard 12-minute long-form video...');
const regularDoc: Video = {
  id: 'doc_12m',
  title: 'The Architecture of Brutalism',
  description: 'An in-depth documentary on 20th century concrete structures.',
  thumbnailUrl: '',
  channelId: 'ch6',
  channelTitle: 'ArchStudio',
  publishedAt: '',
  durationSeconds: 720,
  duration: '12:00',
  contentKind: 'long_form',
};
assert(isVerifiedRegular(regularDoc), '12-minute documentary is verified REGULAR');
assert(isEligibleHomeFeedVideo(regularDoc), '12-minute documentary is ACCEPTED in Home feed');
assert(!isEligibleShortsFeedVideo(regularDoc), '12-minute documentary is REJECTED from Shorts feed');

// TEST 6: In-memory caching efficiency
console.log('\nTest 6: In-memory classification caching...');
const t0 = performance.now();
for (let i = 0; i < 1000; i++) {
  classifyVideo(regularDoc);
}
const elapsed = performance.now() - t0;
assert(elapsed < 20, `1,000 cached lookups executed in ${elapsed.toFixed(2)}ms (< 20ms)`);

console.log('\n===============================================================');
console.log(`TOTAL CHECKS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
console.log('===============================================================');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('🎉 ALL CONTENT CLASSIFICATION TESTS PASSED CLEANLY');
  process.exit(0);
}

