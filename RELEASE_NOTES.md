# YUME (夢) — Release Notes

## Version 1.0.0 (Master Engineering Release) — November 2026

We are pleased to announce the **v1.0.0 Master Engineering Release of Yume (夢)**, transforming Yume into a personalized editorial YouTube client with independent long-form and vertical Shorts recommendation systems, Google multi-account integration, behavioural learning telemetry, and an editorial design aesthetic.

---

### Highlights & Key Capabilities

#### 1. Multi-Account Security & Storage Partitioning (Milestone 1)
- **Zero Cross-Account Bleed:** All client-side storage keys (`watch_history`, `saved_videos`, `playback_positions`, `recent_searches`) are strictly partitioned by authenticated Google account ID (`${key}_${accountId}`).
- **Dynamic Rehydration:** Instantaneous state swap upon switching accounts without page reload.
- **Legacy Migration:** Automatically moves legacy unpartitioned storage to the `guest` namespace.

#### 2. Content Classification & Advanced Multi-Dimensional Search (Milestone 2)
- **Content Kind Taxonomy:** Classifies videos into `long_form`, `short`, `live`, `upcoming`, `playlist`, and `channel`.
- **Search Filtering Sheet:** Filter YouTube search queries by Content Type (`all`, `video`, `channel`, `playlist`) and Video Duration (`any`, `short <4m`, `medium 4-20m`, `long >20m`).
- **Status Badges:** Distinct UI badges for Shorts, Live streams, and Premiere events.

#### 3. Behavioural Learning Telemetry Engine (Milestone 3)
- **Structured Event Bus:** Real-time event tracking for `impression`, `click`, `watch_start`, `watch_progress`, `watch_complete`, `skip`, and `replay`.
- **Engagement Multipliers:** Videos watched to >85% award a positive affinity boost; videos skipped in <=10s incur a skip penalty.
- **Exponential Half-Life Decay:** 7-day half-life decay function ensures the recommendation engine dynamically evolves with user tastes rather than remaining anchored to old history.
- **Bounded Persistence:** Bounded 200-event ring buffer per account namespace prevents storage bloat.

#### 4. Independent Vertical Shorts Ecosystem (Milestone 4)
- **Vertical 9:16 Viewer:** Immersive full-screen vertical player with touch swipe up/down gesture support, mouse wheel scrolling, and keyboard arrow navigation.
- **Independent Shorts Recommendation Engine:** Dedicated `shortsProfiler` and `shortsScorer` tracking vertical dwell time, completion rates, and loop counts.
- **Cross-Profile Isolation:** Zero cross-bleed between rapid vertical Shorts swiping and deep editorial long-form recommendations on the Home feed.
- **Action Rail:** Quick Like, Save to bookmarks, and Share controls directly in the vertical player.

#### 5. Local Custom Playlist Management (Milestone 5)
- **Local Playlists:** Create, rename, and delete custom playlists directly in the Library tab.
- **Video Management:** Add videos from any card feedback menu, reorder videos up and down, and remove items.
- **Continuous Playback:** "Play All" trigger starts seamless queued playback of custom playlists.

#### 6. Recommendation Analytics, Quota Metering & Resilience (Milestone 6)
- **Engagement Metrics:** Real-time Click-Through Rate (CTR) and average dwell time tracking.
- **Shannon Diversity Entropy:** Quantifies creator and topic diversity across recommendation feeds (measured in bits of entropy).
- **Daily Quota Estimator:** Tracks YouTube Data API v3 quota consumption against the default 10,000 unit daily limit, preventing sudden service exhaustion.
- **React Error Boundary:** Graceful error recovery screen with Yume editorial aesthetic and one-click reset action.

#### 7. Production Hardening & Deployment Configuration (Milestone 7)
- **HTTP Security Headers:** Configured `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy` in `vercel.json`.
- **Zero-Secret Client Guarantee:** Google OAuth Client Secret, Refresh Tokens, and AES-256 session keys remain strictly server-side.
- **Production Documentation:** Complete guides for `DEPLOYMENT.md`, `ENVIRONMENT_SETUP.md`, `SECURITY.md`, and updated `ARCHITECTURE.md`.

---

### Automated Verification & Test Coverage

All 7 automated intelligence test suites pass with 100% clean exit codes:
- `tests/intelligence/storageIsolation.test.ts` — Multi-account namespace isolation & legacy migration
- `tests/intelligence/contentClassification.test.ts` — ISO-8601 duration parser & content kind classification
- `tests/intelligence/telemetry.test.ts` — Exponential half-life decay, dwell time, and telemetry bus
- `tests/intelligence/shortsEcosystem.test.ts` — Bidirectional isolation between Shorts and Long-Form models
- `tests/intelligence/playlistManagement.test.ts` — Custom playlist CRUD, reordering, and account isolation
- `tests/intelligence/subscriptionMatching.test.ts` — Exact YouTube Channel ID matching (Zero false positives)
- `tests/intelligence/analytics.test.ts` — CTR, Shannon diversity entropy, and daily API quota tracking

Production TypeScript compilation and Vite bundling (`tsc -b && vite build`) execute cleanly with zero errors.

