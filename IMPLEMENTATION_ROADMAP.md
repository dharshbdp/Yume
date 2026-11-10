# YUME (夢) — Master Implementation Roadmap

**Status:** Active Engineering Execution  
**Target:** 17-Phase Production Readiness & Intelligence Engine  
**Tracking Standard:** Strict Verification & Regression Testing

---

## Master Checklist

- [x] **Phase 1: Core Application Stability** *(Complete & Verified)*
- [x] **Phase 2: Google Account Ecosystem** *(Complete & Verified; Storage Partitioning Fix Pending in M1)*
- [x] **Phase 3: YouTube Content Infrastructure** *(Complete & Verified; Content Classification Pending in M2)*
- [x] **Phase 4: Long-Form Recommendation Engine** *(Complete & Verified; 8 Regression Tests Passing)*
- [ ] **Phase 5: Independent Shorts Ecosystem** *(Pending — Milestone 4)*
- [x] **Phase 6: Subscriptions Experience** *(Complete & Verified)*
- [ ] **Phase 7: Advanced Search and Discovery** *(Partially Complete — Milestone 2)*
- [x] **Phase 8: Video Player & Continuity** *(Complete & Verified)*
- [ ] **Phase 9: Library & Personal Content Management** *(Partially Complete — Milestone 5)*
- [ ] **Phase 10: Behavioural Learning Infrastructure** *(Pending — Milestone 3)*
- [ ] **Phase 11: Recommendation Analytics** *(Partially Complete — Milestone 6)*
- [ ] **Phase 12: Performance & Scalability** *(Partially Complete — Milestone 6)*
- [x] **Phase 13: Security & Privacy** *(Complete & Verified; LocalStorage Partitioning Fix in M1)*
- [x] **Phase 14: PWA & Cross-Platform Experience** *(Complete & Verified)*
- [ ] **Phase 15: Final UI/UX Polish** *(Pending — Milestone 6)*
- [x] **Phase 16: Testing and Quality Assurance** *(Ongoing; 8/8 Unit Regression Tests Passing)*
- [ ] **Phase 17: Production Deployment** *(Pending — Milestone 7)*

---

## Detailed Milestone Execution Plan

### Milestone 1: Security & Storage Isolation (P0 — Immediate)
* **Goal:** Eliminate data bleed across Google accounts in `StorageContext` and `SearchScreen`.
* **Deliverables:**
  1. Refactor `src/context/StorageContext.tsx` to read the active `user?.id || 'guest'` from `useAuth()`.
  2. Scope storage keys to `yume_watch_history_${accountId}`, `yume_saved_videos_${accountId}`, and `yume_playback_positions_${accountId}`.
  3. Re-hydrate storage states dynamically whenever `accountId` changes during account switching.
  4. Scope `src/components/screens/SearchScreen.tsx` recent searches to `yume_recent_searches_${accountId}`.
  5. Add unit and regression tests verifying zero data bleed when toggling accounts.
* **Acceptance Gate:**
  - Account A adds a bookmark and a search query.
  - User switches to Account B.
  - Account B displays 0 bookmarks and 0 recent searches.
  - User switches back to Account A; original items restore perfectly.

---

### Milestone 2: Content Classification & Advanced Search (P1)
* **Goal:** Distinguish content types (long-form, short, live, playlist, channel) and upgrade Search with multi-dimensional filtering.
* **Deliverables:**
  1. Update `src/types/index.ts` to include `contentKind: 'long_form' | 'short' | 'live' | 'upcoming' | 'playlist' | 'channel' | 'unknown'`.
  2. Implement metadata classification in `src/api/youtube.ts` (inspecting duration, aspect ratio, snippet liveBroadcastContent).
  3. Upgrade `searchVideos` in `src/api/youtube.ts` to support `type` parameter (`video`, `channel`, `playlist`) and `videoDuration` (`short`, `medium`, `long`).
  4. Add content type and duration filter pills/sheet in `src/components/screens/SearchScreen.tsx`.
* **Acceptance Gate:**
  - Users can filter search results specifically by Channels, Playlists, or Short videos (<4 min).
  - Live streams and upcoming broadcasts are clearly flagged with status badges.

---

### Milestone 3: Behavioural Learning Telemetry Engine (P1)
* **Goal:** Build the interaction collection bus to capture real user engagement signals.
* **Deliverables:**
  1. Create `src/engine/telemetry.ts` defining structured events:
     `impression`, `click`, `watch_start`, `watch_progress`, `watch_complete`, `skip`, `replay`.
  2. Wire player time tracker in `VideoPlayer.tsx` to emit `watch_progress` and `watch_complete` (>85% duration).
  3. Buffer interaction events in account-scoped IndexedDB / LocalStorage.
  4. Aggregate completion rates and dwell times into `interestProfiler.ts` with exponential temporal decay.
* **Acceptance Gate:**
  - Watching 90% of a video awards a positive engagement multiplier.
  - Skipping a video in the first 10 seconds records a skip penalty.
  - Signals decay naturally over time without permanently anchoring the profile.

---

### Milestone 4: Independent Shorts Ecosystem (P1)
* **Goal:** Build a complete, dedicated Shorts experience with full touch gestures, vertical player, and independent recommendation pipeline.
* **Deliverables:**
  1. Add `'shorts'` to `Screen` type in `src/types/index.ts`.
  2. Add Shorts navigation item to `BottomNav.tsx` and `Header.tsx`.
  3. Build `src/components/screens/ShortsScreen.tsx` with full-screen 9:16 aspect ratio viewer.
  4. Implement touch swipe gesture engine (swipe up for next, swipe down for previous, tap to pause, double-tap to like).
  5. Build `src/engine/shortsProfiler.ts` and `src/engine/shortsScorer.ts` with independent loop/dwell time metrics.
  6. Enforce strict cross-profile isolation: long-form watch events do not pollute Shorts feed, and vice versa.
* **Acceptance Gate:**
  - Fluid vertical reel scrolling on Android Brave and desktop.
  - Video autoplays smoothly; audio/lifecycle properly paused for off-screen items.
  - Shorts recommendations evolve independently from Home recommendations.

---

### Milestone 5: Local Custom Playlist Management (P2)
* **Goal:** Allow users to create, organize, and manage custom playlists locally on their device.
* **Deliverables:**
  1. Add `LocalPlaylist` types to `src/types/index.ts`.
  2. Create `src/context/PlaylistContext.tsx` or extend `StorageContext` with `createPlaylist`, `addToPlaylist`, `removeFromPlaylist`, `deletePlaylist`.
  3. Add "Add to Playlist" action in `VideoCard.tsx` feedback menu.
  4. Provide full playlist manager UI in `LibraryScreen.tsx` under the Playlists tab.
* **Acceptance Gate:**
  - User can create a named playlist, add videos to it, and play all items in sequence.
  - Local playlists persist by `accountId` and never conflict with official YouTube playlists.

---

### Milestone 6: Recommendation Analytics, Quota Diagnostics & UX Polish (P2)
* **Goal:** Comprehensive performance, analytics, and quota management.
* **Deliverables:**
  1. Expand Provenance Diagnostics modal with engagement metrics (impressions, CTR, average watch percentage).
  2. Add API quota tracker in `apiKeyManager.ts` showing estimated daily units consumed.
  3. Perform visual UI audit: remove any residual mock indicators, ensure seamless Android landscape mode.
  4. Add integration tests for full user journey.
* **Acceptance Gate:**
  - Real-time diagnostic metrics reflecting actual user telemetry.
  - Quota warnings before API point exhaustion.

---

### Milestone 7: Production Deployment (P0)
* **Goal:** Production deployment verification on Vercel.
* **Deliverables:**
  1. Verify Vercel Serverless Function bundle size and execution timeouts.
  2. Configure production OAuth redirect URLs in Google Cloud Console.
  3. Generate `DEPLOYMENT.md`, `ENVIRONMENT_SETUP.md`, `SECURITY.md`, `RELEASE_NOTES.md`.
* **Acceptance Gate:**
  - Production build cleanly deployed and verified live with actual Google OAuth sign-in.
