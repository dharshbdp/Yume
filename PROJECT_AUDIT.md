# YUME (夢) — Comprehensive Project Audit
**Generated:** November 2026  
**Auditor:** Lead Systems Architect & Senior Full-Stack Engineer  
**Codebase:** `Z:\Yume`  
**Build Target:** React 18 + TypeScript + Vite 6 + Tailwind CSS (Vercel Serverless Backend)

---

## 1. Executive Summary

Yume has built a functional foundation with a distinctive cinematic editorial design (`#191919`, `#222222`, `#FF5F1F`), custom YouTube iframe player lifecycle management, PKCE-based Google Multi-Account OAuth with AES-256-GCM cookie encryption, and an initial multi-factor recommendation engine.

However, a rigorous inspection of every source file reveals critical functional gaps, architectural disconnects, and unfulfilled product specifications. Most notably:
1. **Shorts is 0% implemented:** There is no vertical 9:16 viewing interface, swipe gesture engine, independent Shorts recommendation model, or Shorts interest profile.
2. **Storage isolation is broken:** `StorageContext` uses global `localStorage` keys for watch history, saved bookmarks, and playback positions, leaking private data across Google accounts and guest mode.
3. **Search history is un-isolated:** `SearchScreen` uses a global key `yume_recent_searches` across all accounts.
4. **Behavioural event collection is non-existent:** There is no structured interaction telemetry (impressions, completion rates, skips, dwell time) to power recommendation learning.
5. **Search is limited to video queries:** Content classification (Channels, Shorts, Playlists, duration filtering) is missing from Search.
6. **Library playlist management is strictly read-only:** Users cannot create, reorder, or edit custom playlists locally.

---

## 2. Feature-by-Feature Implementation Status Report

### Category Legend:
- **[COMPLETE AND VERIFIED]**: Implemented in source, wired to UI, covered by automated or manual runtime tests.
- **[IMPLEMENTED BUT NOT VERIFIED]**: Implemented in code, but lacks integration tests or end-to-end verification.
- **[PARTIALLY IMPLEMENTED]**: Partial code exists, but critical functionality or UI integration is missing.
- **[NOT IMPLEMENTED]**: Zero code or scaffolding exists for this required feature.
- **[BLOCKED BY EXTERNAL LIMITATIONS]**: Constrained by official YouTube Data API v3 scope or quota limits.

---

### Phase 1: Core Application Stability
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Application Routing / Screen Navigation** | COMPLETE AND VERIFIED | `src/App.tsx`, `BottomNav.tsx` | State-driven navigation (`'home' \| 'subscriptions' \| 'search' \| 'library'`). Smooth transitions and popstate support. |
| **Player Persistence Across Navigation** | COMPLETE AND VERIFIED | `src/context/PlayerContext.tsx`, `PlayerSheet.tsx` | Player stays mounted in `App.tsx` root; navigating between screens does not unmount or interrupt audio/video. |
| **Floating MiniPlayer** | COMPLETE AND VERIFIED | `src/components/player/MiniPlayer.tsx` | Appears when video is playing and sheet is minimized. Full play/pause/close controls. |
| **MediaSession Lock-Screen Controls** | COMPLETE AND VERIFIED | `src/context/PlayerContext.tsx` | Synchronizes metadata, artwork, play/pause, seekforward/seekbackward to Android notifications. |
| **PWA Web App Manifest & Service Worker** | COMPLETE AND VERIFIED | `public/manifest.json`, `public/sw.js` | App shell cached, bypasses YouTube streaming media, install prompt captured for Android Brave. |
| **Offline Application Shell** | COMPLETE AND VERIFIED | `public/sw.js`, `index.html` | Serves cached index and assets when offline. |
| **Responsive Layout System** | COMPLETE AND VERIFIED | `src/components/**/*.tsx` | Mobile 1-col, tablet 2-col, desktop 3–4 col responsive grid with safe-area padding. |

---

### Phase 2: Google Account Ecosystem
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Google OAuth 2.0 PKCE Flow** | COMPLETE AND VERIFIED | `api/auth/login.ts`, `api/_lib/crypto.ts` | SHA-256 PKCE code challenge and URL-safe code verifier. State nonce with anti-CSRF cookie. |
| **AES-256-GCM Session Cookie Encryption** | COMPLETE AND VERIFIED | `api/_lib/crypto.ts`, `api/_lib/session.ts` | Tamper-proof authenticated payload stored in `HttpOnly`, `SameSite=Lax` cookie. |
| **Multi-Account Switching & Disconnect** | COMPLETE AND VERIFIED | `api/auth/switch.ts`, `api/auth/disconnect.ts`, `AccountModal.tsx` | Multi-account records preserved; switching active user and removing individual accounts verified. |
| **Account-Specific Subscription Isolation** | COMPLETE AND VERIFIED | `api/youtube/subscriptions.ts`, `RecommendationContext.tsx` | Subscriptions cached strictly by Google User ID (`yume_rec_cache_v2_<accountId>`). |
| **Account-Specific Watch History Isolation** | **PARTIALLY IMPLEMENTED (DEFECT)** | `src/context/StorageContext.tsx` | **CRITICAL FLAW:** `StorageContext` uses a single global key `yume_watch_history`. Switching accounts does not swap or isolate history! |
| **Account-Specific Saved Bookmarks Isolation** | **PARTIALLY IMPLEMENTED (DEFECT)** | `src/context/StorageContext.tsx` | **CRITICAL FLAW:** Uses single global key `yume_saved_videos`. Bookmarks leak across accounts. |
| **Account-Specific Playback Progress Isolation** | **PARTIALLY IMPLEMENTED (DEFECT)** | `src/context/StorageContext.tsx` | **CRITICAL FLAW:** Uses single global key `yume_playback_positions`. Resuming positions leak across accounts. |
| **Account-Specific Search History Isolation** | **PARTIALLY IMPLEMENTED (DEFECT)** | `src/components/screens/SearchScreen.tsx` | **CRITICAL FLAW:** Uses single global key `yume_recent_searches`. Searches leak across accounts. |
| **Automatic Token Expiry & Refresh Rotation** | COMPLETE AND VERIFIED | `api/_lib/session.ts` (`getValidAccessToken`) | Refreshes Google tokens automatically when within 5 minutes of expiration using refresh token. |

---

### Phase 3: YouTube Content Infrastructure
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Multi-Page Subscriptions Retrieval (>50)** | COMPLETE AND VERIFIED | `api/_lib/google.ts`, `api/youtube/subscriptions.ts` | Auto-paginates cursor `nextPageToken` up to 15 pages (750 channels max). |
| **Subscription Uploads Feed (UU convention)** | COMPLETE AND VERIFIED | `api/youtube/subscriptions-feed.ts` | Converts channel `UC...` IDs to `UU...` uploads playlist and aggregates latest videos. |
| **Liked Videos Retrieval** | COMPLETE AND VERIFIED | `api/youtube/liked.ts` | Fetches videos from user's `LL` playlist. |
| **Playlists Retrieval** | COMPLETE AND VERIFIED | `api/youtube/playlists.ts`, `playlist-items.ts` | Fetches user's YouTube playlists and playlist items. |
| **Content Classification System** | **NOT IMPLEMENTED** | `src/types/index.ts` | `Video` interface lacks content type identification (`long_form`, `short`, `live`, `upcoming`, `playlist`, `channel`, `unknown`). |
| **Live Stream & Upcoming Stream Detection** | **NOT IMPLEMENTED** | `src/types/index.ts`, `src/api/youtube.ts` | Metadata does not classify or handle live streams or premiere events. |

---

### Phase 4: Long-Form Recommendation Engine
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Multi-Factor Interest Profiler** | COMPLETE AND VERIFIED | `src/engine/interestProfiler.ts` | Calculates category weights, channel affinity (from viewing/saving), and boosted keywords. |
| **Explainable Video Scorer** | COMPLETE AND VERIFIED | `src/engine/scorer.ts` | Baseline 50, recency boost (+18/+12/+6), watch penalty (-40), jitter, channel affinity (+30). |
| **Strict Subscription Channel Matching (+35)** | COMPLETE AND VERIFIED | `src/engine/scorer.ts`, `tests/...` | Exact channel ID matching against `profile.subscribedChannelIds`. Cannot be triggered by names or categories. |
| **Section 1: For You Shelf** | COMPLETE AND VERIFIED | `src/engine/feedGenerator.ts` | Ranks candidate pool with user interest profile; limits max 2 per creator. |
| **Section 2: From Your Subscriptions Shelf** | COMPLETE AND VERIFIED | `src/engine/feedGenerator.ts` | Strictly isolates verified subscribed creator uploads for authenticated accounts. |
| **Section 3: Discover Something New Shelf** | COMPLETE AND VERIFIED | `src/engine/feedGenerator.ts` | Introduces diverse categories outside top user weights; strict 1 per creator. |
| **Section 4: Continue Watching Shelf** | COMPLETE AND VERIFIED | `src/engine/feedGenerator.ts` | Filters in-progress videos (>5s) and deduplicates against all other shelves. |
| **Section 5: Explore Topics Shelves** | COMPLETE AND VERIFIED | `src/engine/feedGenerator.ts` | Generates thematic discipline shelves from secondary and tertiary category affinities. |
| **Recommendation Feedback Actions** | COMPLETE AND VERIFIED | `src/engine/feedbackManager.ts`, `VideoCard.tsx` | *More like this*, *Not interested*, *Hide channel* persist to account-keyed storage and update feed. |
| **Temporal Interest Decay** | PARTIALLY IMPLEMENTED | `src/engine/interestProfiler.ts` | Linear 30-day decay implemented for watch history, but lacks exponential decay for category weights or search interests. |
| **Recommendation Provenance & Diagnostics** | COMPLETE AND VERIFIED | `HomeScreen.tsx`, `VideoCard.tsx` | Provenance traces exact score, subscription status, and reason breakdown per video. |

---

### Phase 5: Independent Shorts Ecosystem
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Dedicated Vertical 9:16 Shorts Interface** | **NOT IMPLEMENTED** | N/A | No vertical full-screen viewer exists in the codebase. |
| **Touch Swipe Navigation (Up/Down)** | **NOT IMPLEMENTED** | N/A | No touch swipe carousel or gesture detector for Shorts exists. |
| **Shorts Automatic Playback & Preloading** | **NOT IMPLEMENTED** | N/A | No iframe lifecycle manager for vertical Shorts exists. |
| **Independent Shorts Interest Profile** | **NOT IMPLEMENTED** | N/A | No separate profile tracking Shorts completion, swipe-away rate, or replay rate exists. |
| **Shorts Recommendation Pipeline** | **NOT IMPLEMENTED** | N/A | No algorithm exists for scoring and ranking vertical short-form content. |
| **Cross-Profile Isolation (Shorts vs Home)** | **NOT IMPLEMENTED** | N/A | Cannot isolate because Shorts subsystem does not yet exist. |

---

### Phase 6: Subscriptions Experience
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Subscribed Channel Directory & Avatars** | COMPLETE AND VERIFIED | `src/components/screens/SubscriptionsScreen.tsx` | Top avatar carousel + searchable channel grid. |
| **Client-Side Channel Search/Filter** | COMPLETE AND VERIFIED | `src/components/screens/SubscriptionsScreen.tsx` | Instant search filtering by channel title and description. |
| **Aggregated Latest Uploads Feed** | COMPLETE AND VERIFIED | `src/components/screens/SubscriptionsScreen.tsx` | Reverse-chronological feed with manual refresh and account cache. |
| **Channel-Specific Video Filter** | COMPLETE AND VERIFIED | `src/components/screens/SubscriptionsScreen.tsx` | Selecting a channel avatar filters feed to that specific creator's uploads. |
| **New Upload Indicators** | PARTIALLY IMPLEMENTED | `src/components/screens/SubscriptionsScreen.tsx` | Videos show relative upload date, but lack an explicit unread/new dot badge. |

---

### Phase 7: Advanced Search and Discovery
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Direct Video Keyword Search** | COMPLETE AND VERIFIED | `src/api/youtube.ts`, `SearchScreen.tsx` | Full keyword search with pagination and curated fallback. |
| **Direct YouTube URL / Video ID Resolution** | COMPLETE AND VERIFIED | `src/api/youtube.ts` | Pasting a full YouTube URL or 11-char ID resolves directly via oEmbed or catalog. |
| **Sort Filters (Relevance, Date, Views)** | COMPLETE AND VERIFIED | `SearchScreen.tsx` | Mobile-friendly bottom sheet for sort filtering. |
| **Channel Search Filter** | **NOT IMPLEMENTED** | `src/api/youtube.ts` | Cannot search specifically for channels (`type=channel`). |
| **Playlist Search Filter** | **NOT IMPLEMENTED** | `src/api/youtube.ts` | Cannot search specifically for playlists (`type=playlist`). |
| **Duration Filtering (Short/Medium/Long)** | **NOT IMPLEMENTED** | `src/api/youtube.ts` | Missing `videoDuration` API parameter filtering. |
| **Search History Persistence** | PARTIALLY IMPLEMENTED | `SearchScreen.tsx` | Persists in `localStorage`, but leaks across Google accounts. |

---

### Phase 8: Video Player & Continuity
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Official YouTube IFrame API Integration** | COMPLETE AND VERIFIED | `src/components/player/VideoPlayer.tsx` | Uses official `https://www.youtube.com/iframe_api`. |
| **Autoplay & Resume Position Tracking** | COMPLETE AND VERIFIED | `src/components/player/VideoPlayer.tsx` | Saves position every ~2 seconds; resumes seamlessly on re-open. |
| **Playback Speed Control (0.75x - 2.0x)** | COMPLETE AND VERIFIED | `src/components/player/PlayerSheet.tsx` | In-sheet speed selector controlling `setPlaybackRate`. |
| **Related Videos Queue** | COMPLETE AND VERIFIED | `src/components/player/PlayerSheet.tsx`, `src/api/youtube.ts` | Fetches related videos; tapping a related video plays immediately. |
| **Keyboard Shortcuts (Space, K, Left, Right, Esc)** | COMPLETE AND VERIFIED | `src/components/player/PlayerSheet.tsx` | Full desktop keyboard navigation. |
| **Embed Error Handling & YouTube Fallback** | COMPLETE AND VERIFIED | `src/components/player/VideoPlayer.tsx` | Catches 101/150 embed restrictions and provides one-click direct YouTube link. |

---

### Phase 9: Library and Personal Content Management
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Watch History with Progress Indicators** | COMPLETE AND VERIFIED | `src/components/screens/LibraryScreen.tsx` | Displays progress bars, watched timestamps, single-item deletion, and clear confirmation. |
| **Saved Videos / Bookmarks Collection** | COMPLETE AND VERIFIED | `src/components/screens/LibraryScreen.tsx` | Displays bookmarked videos with single-click removal. |
| **Liked Videos (from YouTube LL Playlist)** | COMPLETE AND VERIFIED | `src/components/screens/LibraryScreen.tsx`, `api/youtube/liked.ts` | Reads authorized account's liked videos. |
| **YouTube Playlists Viewer** | COMPLETE AND VERIFIED | `src/components/screens/LibraryScreen.tsx`, `PlaylistModal.tsx` | Lists user's playlists and displays playlist items in an editorial modal. |
| **Local Playlist Creation & Management** | **NOT IMPLEMENTED** | N/A | Users cannot create custom playlists, add videos to them, reorder, or delete local playlists. |

---

### Phase 10: Behavioural Learning Infrastructure
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Structured Interaction Event Bus** | **NOT IMPLEMENTED** | N/A | No event dispatcher for `impression`, `click`, `watch_start`, `watch_progress`, `skip`, `replay`. |
| **Telemetry Event Store** | **NOT IMPLEMENTED** | N/A | No local buffer or indexed storage for user interaction telemetry. |
| **Behavioural Aggregator & Signal Processor** | **NOT IMPLEMENTED** | N/A | Does not calculate dwell time, completion ratios, or swipe-away penalties. |
| **Dynamic Model Learning Updates** | **NOT IMPLEMENTED** | N/A | Recommendations rely on static rules rather than evolving behavioural models. |

---

### Phase 11: Recommendation Analytics
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Provenance Diagnostics Modal** | COMPLETE AND VERIFIED | `src/components/screens/HomeScreen.tsx` | Explains why videos are recommended; displays subscription audit and feedback state. |
| **Engagement & Performance Metrics** | **NOT IMPLEMENTED** | N/A | Does not compute or display impressions, CTR, average watch duration, or completion rate. |
| **Creator & Topic Diversity Metrics** | **NOT IMPLEMENTED** | N/A | Does not display Gini coefficient or Shannon entropy metrics for candidate diversity. |
| **Long-Form vs Shorts Analytics Separation** | **NOT IMPLEMENTED** | N/A | Shorts metrics do not exist. |

---

### Phase 12: Performance, Scalability & Quota Management
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **In-Memory Feed & Discovery Caching** | COMPLETE AND VERIFIED | `src/engine/cache.ts`, `discoveryEngine.ts` | 5-min session cache and 10-min category candidate pools. |
| **Backend Subscriptions & Feed Caching** | COMPLETE AND VERIFIED | `api/youtube/subscriptions.ts`, `subscriptions-feed.ts` | Account-keyed in-memory caching with 5-minute and 3-minute TTLs. |
| **Quota Consumption Diagnostics** | **NOT IMPLEMENTED** | `src/api/apiKeyManager.ts` | Does not estimate or track API points consumed per session (e.g. search.list 100 pts vs playlistItems 1 pt). |
| **Virtualized Lists for Large Feeds** | **NOT IMPLEMENTED** | `HomeScreen.tsx`, `LibraryScreen.tsx` | Feeds render standard DOM grids. Virtualization will be needed for very large libraries. |

---

### Phase 13: Security & Privacy
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Credential Protection** | COMPLETE AND VERIFIED | `api/_lib/config.ts`, `.gitignore` | Client secrets and tokens never sent to frontend; encrypted in HttpOnly cookies. |
| **Account Data Isolation (Backend)** | COMPLETE AND VERIFIED | `api/_lib/session.ts` | Access tokens and sessions partitioned strictly by Google User ID. |
| **Account Data Isolation (Frontend Storage)** | **PARTIALLY IMPLEMENTED (DEFECT)** | `src/context/StorageContext.tsx` | **Defect:** LocalStorage history/saved/positions shared across accounts. Must be partitioned by active `accountId`. |
| **Privacy Controls (History/Tuning Resets)** | COMPLETE AND VERIFIED | `HomeScreen.tsx`, `LibraryScreen.tsx` | Clear history and Reset tuning actions fully functional. |

---

### Phase 14: PWA & Cross-Platform Experience
| Feature | Status | Source Location | Notes & Findings |
| :--- | :--- | :--- | :--- |
| **Installable PWA Manifest** | COMPLETE AND VERIFIED | `public/manifest.json` | Standalone display mode, dark theme `#191919`, full mobile icons. |
| **Android Brave In-App Install Prompt** | COMPLETE AND VERIFIED | `src/App.tsx`, `Header.tsx` | Intercepts `beforeinstallprompt` and exposes one-click install button. |
| **Safe-Area Insets & Android Back Navigation** | COMPLETE AND VERIFIED | `src/App.tsx`, `src/styles/index.css` | Handles `popstate` to close modals, minimize player, and return Home. |

---

## 3. Discovered Architectural Problems & Technical Debt

### 1. StorageContext Account Pollution (CRITICAL DEFECT)
- **Problem:** `StorageContext` initializes and stores watch history, bookmarks, and playback positions under static keys (`yume_watch_history`, `yume_saved_videos`, `yume_playback_positions`).
- **Impact:** When a user switches from Google Account 1 to Google Account 2, Account 2 inherits Account 1's entire watch history, bookmarks, and video progress!
- **Fix Required:** Scope all storage keys to the active `accountId` (e.g. `yume_watch_history_<accountId>`), and reload state immediately upon account transition.

### 2. Search History Account Pollution
- **Problem:** `SearchScreen` uses static `yume_recent_searches` in `localStorage`.
- **Impact:** Recent search queries are shared between different Google accounts and guest mode.
- **Fix Required:** Scope search history keys to `yume_recent_searches_<accountId>`.

### 3. Total Absence of Shorts Infrastructure
- **Problem:** No component, route, state machine, or recommendation pipeline exists for Shorts.
- **Impact:** Fails Product Vision Requirement #2.
- **Fix Required:** Implement Phase 5: dedicated Shorts screen, vertical 9:16 player, swipe gesture listener, independent Shorts interest profiler, and candidate discovery.

### 4. Lack of Content Type Classification
- **Problem:** Videos have no `contentKind` attribute. Any video is treated as standard long-form.
- **Impact:** Cannot distinguish live streams, premiering videos, vertical Shorts, or playlist items.
- **Fix Required:** Add content classification metadata in `src/types/index.ts` and parsing in `src/api/youtube.ts`.

### 5. Missing Telemetry & Behavioural Learning Pipeline
- **Problem:** The recommendation engine relies entirely on post-hoc history items and explicit feedback buttons.
- **Impact:** Cannot measure dwell time, completion rates, skips, or swipe-aways. Fails Phase 10 requirements.
- **Fix Required:** Implement a lightweight client-side behavioural event bus that records structured interaction events and feeds the interest profiler.

---

## 4. Prioritized Execution Order

To achieve production readiness without breaking existing verified functionality, development must proceed in the following prioritized sequence:

```
[Milestone 1: Security & Storage Isolation]
  Fix StorageContext and SearchScreen account partitioning so each Google account
  and guest mode has 100% isolated history, bookmarks, search queries, and playback progress.
        │
        ▼
[Milestone 2: Content Classification & Advanced Search]
  Add content classification (long-form, short, live stream, playlist, channel)
  and upgrade Search with filters (type, duration, sort order, channel search).
        │
        ▼
[Milestone 3: Behavioural Learning Telemetry Engine]
  Implement structured interaction event bus (impressions, dwell time, completion, skips, replays)
  with temporal decay and dynamic profile updates.
        │
        ▼
[Milestone 4: Independent Shorts Ecosystem]
  Build dedicated vertical 9:16 Shorts viewer, swipe up/down gesture engine,
  independent Shorts interest profiler, and separate candidate discovery model.
        │
        ▼
[Milestone 5: Local Playlist Management]
  Add ability to create, name, edit, and organize local custom playlists in Library.
        │
        ▼
[Milestone 6: Recommendation Analytics & Performance Hardening]
  Add metrics dashboard (CTR, dwell time, diversity scores), API quota monitoring,
  and comprehensive end-to-end integration test suite.
```
