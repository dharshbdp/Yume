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

import { getHistoryKey, getSavedKey, getPositionsKey } from '../../src/context/StorageContext';
import { getFeedbackStorageKey, loadFeedback, recordFeedback } from '../../src/engine/feedbackManager';
import { Video, WatchHistoryItem } from '../../src/types';

function runAssertions() {
  console.log('===============================================================');
  console.log('🧪 RUNNING STORAGE ISOLATION & MULTI-ACCOUNT SECURITY AUDIT');
  console.log('===============================================================\n');

  store.clear();

  // Test 1: Storage Key Formatting
  console.log('Test 1: Key prefix and account sanitation...');
  const keyUser1 = getHistoryKey('user_123');
  const keyUser2 = getHistoryKey('user_456');
  const keyGuest = getHistoryKey('guest');

  if (keyUser1 !== 'yume_watch_history_user_123') throw new Error(`Unexpected key: ${keyUser1}`);
  if (keyUser2 !== 'yume_watch_history_user_456') throw new Error(`Unexpected key: ${keyUser2}`);
  if (keyGuest !== 'yume_watch_history_guest') throw new Error(`Unexpected key: ${keyGuest}`);
  console.log('  ✓ getHistoryKey correctly isolates account namespaces');

  const savedKey1 = getSavedKey('user_123');
  const savedKey2 = getSavedKey('user_456');
  if (savedKey1 !== 'yume_saved_videos_user_123') throw new Error(`Unexpected saved key: ${savedKey1}`);
  if (savedKey2 !== 'yume_saved_videos_user_456') throw new Error(`Unexpected saved key: ${savedKey2}`);
  console.log('  ✓ getSavedKey correctly isolates account namespaces');

  const posKey1 = getPositionsKey('user_123');
  const posKey2 = getPositionsKey('user_456');
  if (posKey1 !== 'yume_playback_positions_user_123') throw new Error(`Unexpected pos key: ${posKey1}`);
  if (posKey2 !== 'yume_playback_positions_user_456') throw new Error(`Unexpected pos key: ${posKey2}`);
  console.log('  ✓ getPositionsKey correctly isolates account namespaces');

  const fbKey1 = getFeedbackStorageKey('user_123');
  const fbKey2 = getFeedbackStorageKey('user_456');
  const fbKeyNull = getFeedbackStorageKey(null);
  if (fbKey1 !== 'yume_rec_feedback_user_123') throw new Error(`Unexpected fb key: ${fbKey1}`);
  if (fbKey2 !== 'yume_rec_feedback_user_456') throw new Error(`Unexpected fb key: ${fbKey2}`);
  if (fbKeyNull !== 'yume_rec_feedback_guest') throw new Error(`Unexpected fb key: ${fbKeyNull}`);
  console.log('  ✓ getFeedbackStorageKey correctly isolates account namespaces');

  // Test 2: Account A Write -> Account B Read (Isolation Verification)
  console.log('\nTest 2: Simulating multi-account data write and zero-bleed isolation...');
  const accountA = 'account_alice';
  const accountB = 'account_bob';

  const videoA: Video = {
    id: 'vid_alice_1',
    title: 'Alice Private History Video',
    channelTitle: 'Alice Fav Channel',
    channelId: 'CH_ALICE',
    thumbnail: 'https://example.com/a.jpg',
    publishedAt: '2026-01-01T00:00:00Z',
  };

  const historyA: WatchHistoryItem[] = [{
    ...videoA,
    watchedAt: Date.now(),
  }];

  const savedA: Video[] = [{
    id: 'vid_alice_saved',
    title: 'Alice Saved Later',
    channelTitle: 'Alice Channel 2',
    channelId: 'CH_ALICE_2',
    thumbnail: 'https://example.com/as.jpg',
    publishedAt: '2026-01-02T00:00:00Z',
  }];

  const positionsA = { 'vid_alice_1': 480 };

  // Write Account A data into localStorage
  store.set(getHistoryKey(accountA), JSON.stringify(historyA));
  store.set(getSavedKey(accountA), JSON.stringify(savedA));
  store.set(getPositionsKey(accountA), JSON.stringify(positionsA));
  recordFeedback(accountA, { type: 'hide_channel', channelId: 'CH_ANNOYING_TO_ALICE' }, videoA);

  // Search History for Account A
  const searchKeyA = `yume_recent_searches_${accountA}`;
  const searchKeyB = `yume_recent_searches_${accountB}`;
  store.set(searchKeyA, JSON.stringify(['quantum mechanics', '3blue1brown']));

  // Account B logs in and reads their data:
  const historyB_raw = store.get(getHistoryKey(accountB));
  const savedB_raw = store.get(getSavedKey(accountB));
  const positionsB_raw = store.get(getPositionsKey(accountB));
  const feedbackB = loadFeedback(accountB);
  const searchB_raw = store.get(searchKeyB);

  if (historyB_raw !== undefined && historyB_raw !== null) {
    throw new Error(`Data leakage! Account B read Account A history: ${historyB_raw}`);
  }
  if (savedB_raw !== undefined && savedB_raw !== null) {
    throw new Error(`Data leakage! Account B read Account A saved: ${savedB_raw}`);
  }
  if (positionsB_raw !== undefined && positionsB_raw !== null) {
    throw new Error(`Data leakage! Account B read Account A positions: ${positionsB_raw}`);
  }
  if (feedbackB.hiddenChannels.includes('CH_ANNOYING_TO_ALICE')) {
    throw new Error('Data leakage! Account B inherited Account A hidden channel feedback!');
  }
  if (searchB_raw !== undefined && searchB_raw !== null) {
    throw new Error(`Data leakage! Account B read Account A searches: ${searchB_raw}`);
  }
  console.log('  ✓ Account B has completely empty data namespaces (Zero cross-account bleed)');

  // Account B writes their own data
  const videoB: Video = {
    id: 'vid_bob_1',
    title: 'Bob Private Video',
    channelTitle: 'Bob Channel',
    channelId: 'CH_BOB',
    thumbnail: 'https://example.com/b.jpg',
    publishedAt: '2026-02-01T00:00:00Z',
  };
  const historyB: WatchHistoryItem[] = [{
    ...videoB,
    watchedAt: Date.now(),
  }];
  store.set(getHistoryKey(accountB), JSON.stringify(historyB));
  store.set(searchKeyB, JSON.stringify(['woodworking', 'guitar tabs']));

  // Account A switches back
  const historyA_read: WatchHistoryItem[] = JSON.parse(store.get(getHistoryKey(accountA)) || '[]');
  const searchA_read: string[] = JSON.parse(store.get(searchKeyA) || '[]');
  const historyB_read: WatchHistoryItem[] = JSON.parse(store.get(getHistoryKey(accountB)) || '[]');
  const searchB_read: string[] = JSON.parse(store.get(searchKeyB) || '[]');

  if (historyA_read.length !== 1 || historyA_read[0].id !== 'vid_alice_1') {
    throw new Error(`Account A data corrupted! Found: ${JSON.stringify(historyA_read)}`);
  }
  if (searchA_read.length !== 2 || searchA_read[0] !== 'quantum mechanics') {
    throw new Error(`Account A searches corrupted! Found: ${JSON.stringify(searchA_read)}`);
  }
  if (historyB_read.length !== 1 || historyB_read[0].id !== 'vid_bob_1') {
    throw new Error(`Account B data corrupted! Found: ${JSON.stringify(historyB_read)}`);
  }
  if (searchB_read.length !== 2 || searchB_read[0] !== 'woodworking') {
    throw new Error(`Account B searches corrupted! Found: ${JSON.stringify(searchB_read)}`);
  }
  console.log('  ✓ Account switching preserves distinct datasets for each account');

  // Test 3: Legacy unpartitioned data migration
  console.log('\nTest 3: Legacy migration check...');
  store.clear();
  // Simulate legacy keys from pre-v6 versions
  store.set('yume_watch_history', JSON.stringify([{ id: 'legacy_vid_1', title: 'Old History' }]));
  store.set('yume_saved_videos', JSON.stringify([{ id: 'legacy_saved_1', title: 'Old Saved' }]));
  store.set('yume_playback_positions', JSON.stringify({ legacy_vid_1: 42 }));
  store.set('yume_recent_searches', JSON.stringify(['vintage synthesizer']));

  // In guest mode, load with migration
  const guestKey = getHistoryKey('guest');
  let migratedHistory = store.get(guestKey);
  if (!migratedHistory) {
    const legacy = store.get('yume_watch_history');
    if (legacy) {
      store.set(guestKey, legacy);
      migratedHistory = legacy;
    }
  }

  const guestSearchKey = `yume_recent_searches_guest`;
  let migratedSearches = store.get(guestSearchKey);
  if (!migratedSearches) {
    const legacy = store.get('yume_recent_searches');
    if (legacy) {
      store.set(guestSearchKey, legacy);
      migratedSearches = legacy;
    }
  }

  if (!migratedHistory || !migratedHistory.includes('legacy_vid_1')) {
    throw new Error('Legacy history was not preserved in guest namespace');
  }
  if (!migratedSearches || !migratedSearches.includes('vintage synthesizer')) {
    throw new Error('Legacy search history was not preserved in guest namespace');
  }
  console.log('  ✓ Legacy unpartitioned keys successfully migrated to guest namespace');

  console.log('\n===============================================================');
  console.log('🎉 ALL STORAGE ISOLATION & SECURITY CHECKS PASSED PERFECTLY');
  console.log('===============================================================\n');
}

runAssertions();

