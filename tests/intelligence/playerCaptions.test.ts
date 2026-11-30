import assert from 'node:assert/strict';
import {
  CAPTIONS_PREF_KEY,
  loadCaptionsPreference,
  saveCaptionsPreference,
  pickCaptionTrack,
  applyIframeCaptions,
} from '../../src/utils/playerCaptions';

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
  setItem: (key: string, val: string) => {
    store.set(key, String(val));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => store.clear(),
};

function runPlayerCaptionsTests() {
  console.log('===============================================================');
  console.log('🧪 RUNNING PLAYER CAPTIONS & TRACK PREFERENCE TESTS');
  console.log('===============================================================');

  // 1. Defaults to false (off) unless explicitly enabled
  assert.equal(loadCaptionsPreference(), false, 'Captions must default to OFF');
  saveCaptionsPreference(true);
  assert.equal(store.get(CAPTIONS_PREF_KEY), 'true');
  assert.equal(loadCaptionsPreference(), true, 'Captions preference persists ON');
  saveCaptionsPreference(false);
  assert.equal(loadCaptionsPreference(), false, 'Captions preference persists OFF');
  console.log('  ✓ Persisted preference defaults OFF and toggles cleanly');

  // 2. Track picking prioritizes manual English, then auto English, then first track
  const manualTrack = pickCaptionTrack([
    { languageCode: 'es', kind: 'standard' },
    { languageCode: 'en', kind: 'asr' },
    { languageCode: 'en-US', kind: 'standard' },
  ]);
  assert.equal(manualTrack.languageCode, 'en-US');

  const asrFallback = pickCaptionTrack([
    { languageCode: 'fr', kind: 'standard' },
    { languageCode: 'en', kind: 'asr' },
  ]);
  assert.equal(asrFallback.languageCode, 'en');

  const nonEnglishFallback = pickCaptionTrack([{ languageCode: 'ja', kind: 'standard' }]);
  assert.equal(nonEnglishFallback.languageCode, 'ja');

  const emptyFallback = pickCaptionTrack([]);
  assert.deepEqual(emptyFallback, { languageCode: 'en' });
  console.log('  ✓ Track priority selection verified');

  // 3. applyIframeCaptions clears both `captions` and `cc` tracks when disabled
  const calls: Array<{ method: string; mod: string; prop?: string; val?: unknown }> = [];
  const fakePlayer = {
    loadModule(mod: string) {
      calls.push({ method: 'loadModule', mod });
    },
    getOption(mod: string, prop: string) {
      calls.push({ method: 'getOption', mod, prop });
      if (mod === 'captions' && prop === 'tracklist') {
        return [{ languageCode: 'en', kind: 'standard' }];
      }
      return undefined;
    },
    setOption(mod: string, prop: string, val: unknown) {
      calls.push({ method: 'setOption', mod, prop, val });
    },
  };

  const offRes = applyIframeCaptions(fakePlayer, false);
  assert.equal(offRes.applied, true);
  assert.equal(offRes.trackCount, 1);
  const clearCalls = calls.filter((c) => c.method === 'setOption');
  assert.equal(clearCalls.length, 2);
  assert.deepEqual(clearCalls[0], { method: 'setOption', mod: 'captions', prop: 'track', val: {} });
  assert.deepEqual(clearCalls[1], { method: 'setOption', mod: 'cc', prop: 'track', val: {} });

  // 4. applyIframeCaptions loads module & selects best track when enabled
  calls.length = 0;
  const onRes = applyIframeCaptions(fakePlayer, true);
  assert.equal(onRes.applied, true);
  assert.ok(calls.some((c) => c.method === 'loadModule' && c.mod === 'captions'));
  assert.ok(
    calls.some(
      (c) =>
        c.method === 'setOption' &&
        c.mod === 'captions' &&
        c.prop === 'track' &&
        (c.val as any)?.languageCode === 'en'
    )
  );
  console.log('  ✓ YT.Player captions enable/disable calls verified');
  console.log('\n🎉 ALL PLAYER CAPTIONS TESTS PASSED');
}

runPlayerCaptionsTests();
