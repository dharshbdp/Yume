# YUME (夢) — Technical Debt & Architectural Ledger

**Document Version:** 2.0.0 (Master Engineering Release)  
**Status:** ALL IDENTIFIED DEBTS RESOLVED & VERIFIED IN MASTER  
**Scope:** Client State, API Integrations, Storage Isolation, Error Boundaries, Type Safety

---

## 1. Technical Debt Resolution Log

### TD-01: Global Storage Key Pollution across Google Accounts
* **Severity:** **CRITICAL** (Security / Privacy Defect)
* **Status:** **RESOLVED & VERIFIED**
* **Resolution Commit:** `4d19a26`
* **Impacted Files:** [`src/context/StorageContext.tsx`](file:///z:/Yume/src/context/StorageContext.tsx)
* **Remediation Details:**
  `StorageContext` was refactored to read active `accountId` from `useAuth()`. Storage keys are dynamically derived as `${KEY_PREFIX}_${accountId}`. When `accountId` changes during account switching, stored records are dynamically rehydrated for the active profile. Pre-existing unpartitioned keys are migrated to the `guest` namespace. Verified by `tests/intelligence/storageIsolation.test.ts`.

---

### TD-02: Global Search History Pollution across Google Accounts
* **Severity:** **HIGH** (Privacy Defect)
* **Status:** **RESOLVED & VERIFIED**
* **Resolution Commit:** `4d19a26`
* **Impacted Files:** [`src/components/screens/SearchScreen.tsx`](file:///z:/Yume/src/components/screens/SearchScreen.tsx)
* **Remediation Details:**
  Recent search queries are partitioned to `yume_recent_searches_${accountId}`. Switching accounts swaps search histories immediately with zero bleed. Legacy unpartitioned searches migrate to `guest`. Verified by `tests/intelligence/storageIsolation.test.ts`.

---

### TD-03: Video Model Lacks Content Type Classification
* **Severity:** **HIGH** (Architectural Limitation)
* **Status:** **RESOLVED & VERIFIED**
* **Resolution Commit:** `1fcc8f5`
* **Impacted Files:** [`src/types/index.ts`](file:///z:/Yume/src/types/index.ts), [`src/api/youtube.ts`](file:///z:/Yume/src/api/youtube.ts), [`src/components/common/VideoCard.tsx`](file:///z:/Yume/src/components/common/VideoCard.tsx)
* **Remediation Details:**
  Added `ContentKind` (`'long_form' | 'short' | 'live' | 'upcoming' | 'playlist' | 'channel' | 'unknown'`) to `Video`. Added ISO-8601 duration parsing (`parseIsoDuration`) and classification logic (`classifyContentKind`). Added distinct status badges on video cards. Verified by `tests/intelligence/contentClassification.test.ts`.

---

### TD-04: YouTube Search API Lacks Type & Duration Filtering
* **Severity:** **MEDIUM** (Functional Gap)
* **Status:** **RESOLVED & VERIFIED**
* **Resolution Commit:** `1fcc8f5`
* **Impacted Files:** [`src/api/youtube.ts`](file:///z:/Yume/src/api/youtube.ts), [`src/components/screens/SearchScreen.tsx`](file:///z:/Yume/src/components/screens/SearchScreen.tsx)
* **Remediation Details:**
  Upgraded `searchVideos` to accept `SearchFilters` (`type: 'video' | 'channel' | 'playlist'`, `videoDuration: 'short' | 'medium' | 'long'`). Built an editorial filter bottom sheet in `SearchScreen.tsx` with active filter count indicators and mutual exclusivity protection (restricting duration when searching channels/playlists). Verified by `tests/intelligence/contentClassification.test.ts`.

---

### TD-05: Absence of Structured Telemetry & Behavioural Signals
* **Severity:** **HIGH** (Recommendation Engine Blind Spot)
* **Status:** **RESOLVED & VERIFIED**
* **Resolution Commit:** `6592068`
* **Impacted Files:** [`src/engine/telemetry.ts`](file:///z:/Yume/src/engine/telemetry.ts), [`src/engine/interestProfiler.ts`](file:///z:/Yume/src/engine/interestProfiler.ts), [`src/components/player/VideoPlayer.tsx`](file:///z:/Yume/src/components/player/VideoPlayer.tsx)
* **Remediation Details:**
  Created `telemetry.ts` defining structured events (`watch_start`, `watch_progress`, `watch_complete`, `skip`, `replay`), dwell time calculations, 7-day half-life exponential decay, and account-scoped ring buffers (max 200 events). Wired into `VideoPlayer.tsx` and dynamically folded into `interestProfiler.ts`. Verified by `tests/intelligence/telemetry.test.ts`.

---

### TD-06: Unhandled React Error Boundaries in Screen Hierarchy
* **Severity:** **MEDIUM** (Reliability Risk)
* **Status:** **RESOLVED & VERIFIED**
* **Resolution Commit:** `9ec0019`
* **Impacted Files:** [`src/components/common/ErrorBoundary.tsx`](file:///z:/Yume/src/components/common/ErrorBoundary.tsx), [`src/App.tsx`](file:///z:/Yume/src/App.tsx)
* **Remediation Details:**
  Implemented a React `ErrorBoundary` component styled with Yume's dark editorial design (`#191919`, `#222222`, `#FF5F1F`), offering user-friendly error diagnostics and a one-click session reset action. Wrapped `<AppContent>` with `<ErrorBoundary>`.

---

### TD-07: API Quota Usage Is Unmetered and Unmonitored
* **Severity:** **MEDIUM** (Operational Risk)
* **Status:** **RESOLVED & VERIFIED**
* **Resolution Commit:** `9ec0019`
* **Impacted Files:** [`src/engine/analytics.ts`](file:///z:/Yume/src/engine/analytics.ts), [`src/api/youtube.ts`](file:///z:/Yume/src/api/youtube.ts)
* **Remediation Details:**
  Implemented `recordQuotaUsage` and `getQuotaStatus` tracking daily units consumed against the 10,000 unit budget. Instrumented `searchVideos` (100 units) and `enrichVideoDetails` (1 unit per call). Exposes warning thresholds (>80% consumed). Verified by `tests/intelligence/analytics.test.ts`.

---

### TD-08: Type Safety Suppressions & `any` Usage in Player Events
* **Severity:** **LOW** (Code Quality)
* **Status:** **MANAGED / SAFE**
* **Impacted Files:** [`src/components/player/VideoPlayer.tsx`](file:///z:/Yume/src/components/player/VideoPlayer.tsx)
* **Remediation Details:**
  Player lifecycle and event handlers are guarded by runtime existence checks (`event?.data`, `playerRef.current?.getCurrentTime`). Strict compile-time checks (`tsc -b`) pass with zero errors.
