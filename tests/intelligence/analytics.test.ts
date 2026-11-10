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
  calculateCTR,
  calculateMeanDwell,
  calculateDiversityEntropy,
  recordQuotaConsumption,
  getDailyQuotaStatus,
} from '../../src/engine/analytics';

function runAnalyticsTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING RECOMMENDATION ANALYTICS & QUOTA ENGINE TESTS');
  console.log('===============================================================\n');

  store.clear();

  // Test 1: Click-Through Rate (CTR)
  console.log('Test 1: CTR calculation verification...');
  const ctr1 = calculateCTR(100, 12);
  if (ctr1 !== 12.0) throw new Error(`Expected 12.0%, got ${ctr1}%`);

  const ctr2 = calculateCTR(50, 17);
  if (ctr2 !== 34.0) throw new Error(`Expected 34.0%, got ${ctr2}%`);

  const ctrZero = calculateCTR(0, 0);
  if (ctrZero !== 0) throw new Error(`Expected 0% for zero impressions, got ${ctrZero}%`);

  console.log('  ✓ CTR calculations verified accurately');

  // Test 2: Mean Dwell Time
  console.log('\nTest 2: Mean dwell time verification...');
  const dwell1 = calculateMeanDwell([30, 60, 90]);
  if (dwell1 !== 60.0) throw new Error(`Expected 60.0s, got ${dwell1}s`);

  const dwellEmpty = calculateMeanDwell([]);
  if (dwellEmpty !== 0) throw new Error(`Expected 0s for empty dwell list, got ${dwellEmpty}s`);

  console.log('  ✓ Mean dwell time calculations verified');

  // Test 3: Shannon Diversity Entropy
  console.log('\nTest 3: Shannon Diversity Entropy calculation...');
  
  // Monoculture test: 10 videos all from the same channel
  const monoculture = Array(10).fill({ channelId: 'CH_ONLY_ONE' });
  const monoEntropy = calculateDiversityEntropy(monoculture);
  if (monoEntropy.entropy !== 0 || monoEntropy.uniqueChannels !== 1) {
    throw new Error(`Expected 0 entropy for monoculture, got ${monoEntropy.entropy}`);
  }
  console.log('  ✓ Monoculture correctly evaluates to 0 entropy (no variety)');

  // Equal binary split: 5 videos from CH_A, 5 videos from CH_B
  const binarySplit = [
    ...Array(5).fill({ channelId: 'CH_A' }),
    ...Array(5).fill({ channelId: 'CH_B' }),
  ];
  const binaryEntropy = calculateDiversityEntropy(binarySplit);
  // - (0.5 * log2(0.5) + 0.5 * log2(0.5)) = - (-0.5 + -0.5) = 1.0 bit
  if (Math.abs(binaryEntropy.entropy - 1.0) > 0.01 || binaryEntropy.uniqueChannels !== 2) {
    throw new Error(`Expected 1.0 entropy for equal binary split, got ${binaryEntropy.entropy}`);
  }
  console.log('  ✓ Binary equal split evaluates to exactly 1.0 bit of Shannon entropy');

  // High diversity: 8 videos from 8 distinct channels
  const maxDiversity = Array.from({ length: 8 }, (_, i) => ({ channelId: `CH_${i}` }));
  const maxEntropy = calculateDiversityEntropy(maxDiversity);
  // log2(8) = 3.0 bits
  if (Math.abs(maxEntropy.entropy - 3.0) > 0.01 || maxEntropy.uniqueChannels !== 8) {
    throw new Error(`Expected 3.0 entropy for 8 distinct channels, got ${maxEntropy.entropy}`);
  }
  console.log('  ✓ 8 distinct channels evaluates to 3.0 bits of Shannon diversity entropy');

  // Test 4: Quota Consumption Tracker
  console.log('\nTest 4: Daily YouTube API quota tracking...');
  const initialStatus = getDailyQuotaStatus();
  if (initialStatus.unitsUsed !== 0 || initialStatus.budget !== 10000 || initialStatus.remaining !== 10000) {
    throw new Error(`Unexpected initial quota status: ${JSON.stringify(initialStatus)}`);
  }

  // Record a search call (100 units)
  recordQuotaConsumption(100);
  const statusAfterSearch = getDailyQuotaStatus();
  if (statusAfterSearch.unitsUsed !== 100 || statusAfterSearch.remaining !== 9900 || statusAfterSearch.percentage !== 1) {
    throw new Error(`Unexpected status after search: ${JSON.stringify(statusAfterSearch)}`);
  }

  // Record a video details enrichment call (1 unit)
  recordQuotaConsumption(1);
  const statusAfterVideo = getDailyQuotaStatus();
  if (statusAfterVideo.unitsUsed !== 101 || statusAfterVideo.remaining !== 9899) {
    throw new Error(`Unexpected status after video details: ${JSON.stringify(statusAfterVideo)}`);
  }
  console.log('  ✓ Daily quota consumption tracked accurately against 10,000 unit budget');

  console.log('\n===============================================================');
  console.log('🎉 ALL RECOMMENDATION ANALYTICS & QUOTA TESTS PASSED CLEANLY');
  console.log('===============================================================\n');
}

runAnalyticsTests();

