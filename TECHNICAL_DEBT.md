# YUME (夢) — Technical Debt & Architectural Weaknesses

**Document Version:** 1.0  
**Status:** Actively Managed  
**Scope:** Client State, API Integrations, Storage Isolation, Error Boundaries, Type Safety

---

## 1. Technical Debt Inventory

### TD-01: Global Storage Key Pollution across Google Accounts
* **Severity:** **CRITICAL** (Security / Privacy Defect)
* **Impacted Files:** [`src/context/StorageContext.tsx`](file:///z:/Yume/src/context/StorageContext.tsx)
* **Description:**
  `StorageContext` uses static constants:
  ```typescript
  const HISTORY_KEY = 'yume_watch_history';
  const SAVED_KEY = 'yume_saved_videos';
  const POSITIONS_KEY = 'yume_playback_positions';
  ```
  Because these keys are not qualified with the active Google user ID, when a user switches accounts or signs out to guest mode, all watch history, bookmarks, and playback positions are shared between accounts.
* **Remediation:**
  Connect `StorageContext` to `useAuth()`. Dynamically derive keys as `${KEY_PREFIX}_${user?.id || 'guest'}` and trigger state re-hydration whenever `user?.id` changes.
* **Target Milestone:** Milestone 1.

---

### TD-02: Global Search History Pollution across Google Accounts
* **Severity:** **HIGH** (Privacy Defect)
* **Impacted Files:** [`src/components/screens/SearchScreen.tsx`](file:///z:/Yume/src/components/screens/SearchScreen.tsx)
* **Description:**
  Recent search queries are saved to a static key `yume_recent_searches` in `localStorage`. Private search queries remain visible when switching between accounts.
* **Remediation:**
  Derive the search history key as `yume_recent_searches_${user?.id || 'guest'}`.
* **Target Milestone:** Milestone 1.

---

### TD-03: Video Model Lacks Content Type Classification
* **Severity:** **HIGH** (Architectural Limitation)
* **Impacted Files:** [`src/types/index.ts`](file:///z:/Yume/src/types/index.ts), [`src/api/youtube.ts`](file:///z:/Yume/src/api/youtube.ts)
* **Description:**
  The `Video` interface does not differentiate between long-form videos, Shorts, live streams, upcoming broadcasts, or playlist items. Everything is assumed to be a standard 16:9 on-demand video.
* **Remediation:**
  Add `contentKind: 'long_form' | 'short' | 'live' | 'upcoming' | 'playlist' | 'channel' | 'unknown'` to `Video`. Implement heuristics in `youtube.ts` to inspect snippet/contentDetails (`liveBroadcastContent`, duration format, aspect ratio).
* **Target Milestone:** Milestone 2.

---

### TD-04: YouTube Search API Lacks Type & Duration Filtering
* **Severity:** **MEDIUM** (Functional Gap)
* **Impacted Files:** [`src/api/youtube.ts`](file:///z:/Yume/src/api/youtube.ts), [`src/components/screens/SearchScreen.tsx`](file:///z:/Yume/src/components/screens/SearchScreen.tsx)
* **Description:**
  `searchVideos` hard-codes `type: 'video'` and does not pass `videoDuration` (`short`, `medium`, `long`). Users cannot search specifically for channels or playlists.
* **Remediation:**
  Add `SearchFilters` parameters to `searchVideos` and expose filter chips in `SearchScreen`.
* **Target Milestone:** Milestone 2.

---

### TD-05: Absence of Structured Telemetry & Behavioural Signals
* **Severity:** **HIGH** (Recommendation Engine Blind Spot)
* **Impacted Files:** [`src/context/PlayerContext.tsx`](file:///z:/Yume/src/context/PlayerContext.tsx), [`src/engine/interestProfiler.ts`](file:///z:/Yume/src/engine/interestProfiler.ts)
* **Description:**
  The recommendation engine only learns from discrete history items and explicit feedback buttons (*More like this* / *Not interested*). It has no awareness of dwell time, completion rate (>80%), quick skips (<10s), replays, or card impression counts.
* **Remediation:**
  Build `src/engine/telemetry.ts` event bus with local event store, capturing `watch_progress`, `watch_complete`, `skip`, and `impression`.
* **Target Milestone:** Milestone 3.

---

### TD-06: Unhandled React Error Boundaries in Screen Hierarchy
* **Severity:** **MEDIUM** (Reliability Risk)
* **Impacted Files:** [`src/App.tsx`](file:///z:/Yume/src/App.tsx)
* **Description:**
  If an unhandled exception occurs in a screen (e.g. malformed metadata in a video card or third-party iframe failure), the entire React tree can crash to a blank screen.
* **Remediation:**
  Implement a custom `ErrorBoundary` component with Yume's dark editorial styling and a "Reload Section" recovery action.
* **Target Milestone:** Milestone 6.

---

### TD-07: API Quota Usage Is Unmetered and Unmonitored
* **Severity:** **MEDIUM** (Operational Risk)
* **Impacted Files:** [`src/api/apiKeyManager.ts`](file:///z:/Yume/src/api/apiKeyManager.ts), [`src/api/youtube.ts`](file:///z:/Yume/src/api/youtube.ts)
* **Description:**
  YouTube Data API v3 enforces a default daily quota of 10,000 units (`search.list` costs 100 units; `videos.list` costs 1 unit). The application does not meter or estimate points consumed per session, making it vulnerable to sudden quota exhaustion.
* **Remediation:**
  Implement an in-memory & local-storage quota consumption estimator in `apiKeyManager.ts` that tracks estimated daily units consumed and warns users before quota exhaustion.
* **Target Milestone:** Milestone 6.

---

### TD-08: Type Safety Suppressions & `any` Usage in Player Events
* **Severity:** **LOW** (Code Quality)
* **Impacted Files:** [`src/components/player/VideoPlayer.tsx`](file:///z:/Yume/src/components/player/VideoPlayer.tsx), [`src/components/player/PlayerSheet.tsx`](file:///z:/Yume/src/components/player/PlayerSheet.tsx)
* **Description:**
  YouTube IFrame API events (`onReady`, `onStateChange`, `onError`) currently use `event: any` and `playerRef: MutableRefObject<any>`.
* **Remediation:**
  Define strict TypeScript interfaces for YouTube IFrame Player API (`YT.Player`, `YT.PlayerEvent`, `YT.OnStateChangeEvent`).
* **Target Milestone:** Milestone 6.
