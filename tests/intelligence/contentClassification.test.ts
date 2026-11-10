// Node environment polyfill for browser globals
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    location: { origin: 'http://localhost:3000' },
  };
}

import { parseIsoDuration, classifyContentKind, formatDuration } from '../../src/api/youtube';

function runClassificationTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING CONTENT CLASSIFICATION & DURATION PARSER TESTS');
  console.log('===============================================================\n');

  // Test 1: parseIsoDuration
  console.log('Test 1: ISO-8601 Duration Parser verification...');
  const d1 = parseIsoDuration('PT58S');
  if (d1 !== 58) throw new Error(`Expected 58s, got ${d1}`);

  const d2 = parseIsoDuration('PT1M20S');
  if (d2 !== 80) throw new Error(`Expected 80s, got ${d2}`);

  const d3 = parseIsoDuration('PT1H2M10S');
  if (d3 !== 3730) throw new Error(`Expected 3730s, got ${d3}`);

  const d4 = parseIsoDuration('P1DT1H');
  if (d4 !== 90000) throw new Error(`Expected 90000s, got ${d4}`);

  const d5 = parseIsoDuration('');
  if (d5 !== 0) throw new Error(`Expected 0s for empty string, got ${d5}`);

  const d6 = parseIsoDuration('INVALID_FORMAT');
  if (d6 !== 0) throw new Error(`Expected 0s for invalid string, got ${d6}`);

  console.log('  ✓ parseIsoDuration successfully parsed all ISO duration formats');

  // Test 2: formatDuration
  console.log('\nTest 2: Human-readable duration formatting...');
  const f1 = formatDuration('PT58S');
  if (f1 !== '0:58') throw new Error(`Expected 0:58, got ${f1}`);

  const f2 = formatDuration('PT14M22S');
  if (f2 !== '14:22') throw new Error(`Expected 14:22, got ${f2}`);

  const f3 = formatDuration('PT1H2M10S');
  if (f3 !== '1:02:10') throw new Error(`Expected 1:02:10, got ${f3}`);

  const f4 = formatDuration('P1DT2H3M4S');
  if (f4 !== '26:03:04') throw new Error(`Expected 26:03:04, got ${f4}`);

  console.log('  ✓ formatDuration successfully formats hours, minutes, and seconds');

  // Test 3: classifyContentKind
  console.log('\nTest 3: Content kind classification...');
  
  // Live broadcast overrides duration
  const cLive = classifyContentKind({ liveBroadcastContent: 'live', durationSeconds: 0 });
  if (cLive !== 'live') throw new Error(`Expected 'live', got '${cLive}'`);
  console.log('  ✓ Correctly classifies live broadcasts');

  // Upcoming broadcast
  const cUpcoming = classifyContentKind({ liveBroadcastContent: 'upcoming' });
  if (cUpcoming !== 'upcoming') throw new Error(`Expected 'upcoming', got '${cUpcoming}'`);
  console.log('  ✓ Correctly classifies upcoming premieres/streams');

  // Channel format
  const cChannel = classifyContentKind({ kind: 'youtube#channel' });
  if (cChannel !== 'channel') throw new Error(`Expected 'channel', got '${cChannel}'`);
  console.log('  ✓ Correctly classifies channel search items');

  // Playlist format
  const cPlaylist = classifyContentKind({ kind: 'youtube#playlist' });
  if (cPlaylist !== 'playlist') throw new Error(`Expected 'playlist', got '${cPlaylist}'`);
  console.log('  ✓ Correctly classifies playlist search items');

  // Shorts boundary test: <= 60 seconds
  const cShort1 = classifyContentKind({ durationSeconds: 30 });
  if (cShort1 !== 'short') throw new Error(`Expected 'short' for 30s, got '${cShort1}'`);

  const cShort2 = classifyContentKind({ durationSeconds: 60 });
  if (cShort2 !== 'short') throw new Error(`Expected 'short' for 60s, got '${cShort2}'`);
  console.log('  ✓ Correctly classifies <= 60s videos as Shorts');

  // Long form boundary test: > 60 seconds
  const cLong1 = classifyContentKind({ durationSeconds: 61 });
  if (cLong1 !== 'long_form') throw new Error(`Expected 'long_form' for 61s, got '${cLong1}'`);

  const cLong2 = classifyContentKind({ durationSeconds: 3600 });
  if (cLong2 !== 'long_form') throw new Error(`Expected 'long_form' for 3600s, got '${cLong2}'`);
  console.log('  ✓ Correctly classifies > 60s videos as long-form');

  console.log('\n===============================================================');
  console.log('🎉 ALL CONTENT CLASSIFICATION & ADVANCED SEARCH TESTS PASSED');
  console.log('===============================================================\n');
}

runClassificationTests();

