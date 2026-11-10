# YUME (夢) — Architectural Specification

**Product:** Personalized Editorial YouTube Client  
**Architecture Version:** 2.0 (Dual Long-Form & Shorts Recommendation Pipelines)  
**Security Standard:** OAuth 2.0 PKCE + AES-256-GCM Encrypted HttpOnly Cookies + Strict Account Partitioning

---

## 1. High-Level System Architecture

```text
 ┌─────────────────────────────────────────────────────────────────────────────┐
 │                             CLIENT LAYER (BROWSER)                          │
 │                                                                             │
 │   ┌───────────────────────┐   ┌─────────────────────────────────────────┐   │
 │   │      APP ROUTING      │   │             PERSISTENT PLAYER           │   │
 │   │  Home │ Shorts │ Subs │   │   YouTube IFrame API │ MediaSession     │   │
 │   │  Search │ Library     │   │   MiniPlayer │ Fullscreen Sheet         │   │
 │   └───────────┬───────────┘   └────────────────────┬────────────────────┘   │
 │               │                                    │                        │
 │   ┌───────────▼────────────────────────────────────▼────────────────────┐   │
 │   │                         APPLICATION CONTEXTS                        │   │
 │   │   AuthContext │ StorageContext │ RecommendationContext │ PlayerCtx  │   │
 │   └───────────┬─────────────────────────────────────────────────────────┘   │
 │               │                                                             │
 │   ┌───────────▼───────────┐   ┌─────────────────────────────────────────┐   │
 │   │  DUAL RECOMMENDATION  │   │         BEHAVIOURAL TELEMETRY           │   │
 │   │  Long-Form Pipeline   │   │  Impression │ Click │ Completion        │   │
 │   │  Shorts Pipeline      │   │  Dwell Time │ Skip Rate │ Replay Rate   │   │
 │   └───────────┬───────────┘   └────────────────────┬────────────────────┘   │
 └───────────────┼────────────────────────────────────┼────────────────────────┘
                 │ Same-Origin HTTP (Encrypted Cookie)│
                 ▼                                    ▼
 ┌─────────────────────────────────────────────────────────────────────────────┐
 │                    BACKEND SERVERLESS LAYER (VERCEL / VITE)                 │
 │                                                                             │
 │   ┌───────────────────────┐   ┌─────────────────────────────────────────┐   │
 │   │      AUTH ROUTES      │   │             YOUTUBE API PROXY           │   │
 │   │  /api/auth/login      │   │  /api/youtube/subscriptions (multi-page)│   │
 │   │  /api/auth/callback   │   │  /api/youtube/subscriptions-feed        │   │
 │   │  /api/auth/session    │   │  /api/youtube/liked │ /playlists        │   │
 │   │  /api/auth/switch     │   │  /api/youtube/channel-videos            │   │
 │   └───────────┬───────────┘   └────────────────────┬────────────────────┘   │
 │               │                                    │                        │
 │   ┌───────────▼────────────────────────────────────▼────────────────────┐   │
 │   │                      CORE SECURITY MODULES                          │   │
 │   │   AES-256-GCM Crypto │ PKCE S256 │ Refresh Token Rotator            │   │
 │   └────────────────────────────────────────┬────────────────────────────┘   │
 └────────────────────────────────────────────┼────────────────────────────────┘
                                              │ Bearer Access Token
                                              ▼
 ┌─────────────────────────────────────────────────────────────────────────────┐
 │                     GOOGLE / YOUTUBE DATA API v3                            │
 │         OAuth 2.0 Token Server │ Subscriptions │ Playlists │ Videos         │
 └─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Client Architecture & Component Hierarchy

### 2.1 Provider Tree & State Boundaries
The application is wrapped in strict order to preserve playback continuity and authentication state:

```text
<StorageProvider>           ← Owns account-keyed watch history, bookmarks, and positions
  <PlayerProvider>          ← Owns YouTube iframe instance, playback state, and MediaSession
    <AuthProvider>          ← Owns Google multi-account session restoration and switcher
      <RecommendationProvider> ← Owns candidate ingestion, scoring, feedback, and diagnostics
        <AppContent>        ← Owns screen routing ('home' | 'shorts' | 'subscriptions' | 'search' | 'library')
```

### 2.2 Persistent Player Model
The video player (`PlayerSheet.tsx` and `VideoPlayer.tsx`) is rendered at the root level of `App.tsx`:
1. Navigating between `home`, `shorts`, `subscriptions`, `search`, and `library` merely updates the active view; it **never unmounts** the root player component.
2. When the user collapses the active video, `isPlayerOpen` becomes `false` and the `MiniPlayer.tsx` bar docks to the bottom navigation edge with full playback controls.
3. Lock screen and background notification controls are continuously driven by `navigator.mediaSession` in `PlayerContext.tsx`.

---

## 3. Backend & Security Architecture

### 3.1 OAuth 2.0 PKCE Flow
1. **Initiation (`/api/auth/login`):**
   - Generates a 48-byte URL-safe `code_verifier`.
   - Computes `code_challenge = BASE64URL(SHA256(code_verifier))`.
   - Generates an anti-CSRF state nonce.
   - Encrypts `{ verifier, nonce, returnTo }` into a temporary `HttpOnly` cookie (`yume_oauth_state`).
   - Redirects to `https://accounts.google.com/o/oauth2/v2/auth` with `code_challenge_method=S256`.
2. **Callback Handling (`/api/auth/callback`):**
   - Validates state against `yume_oauth_state` cookie.
   - Exchanges authorization code + `code_verifier` with Google's token endpoint.
   - Fetches Google User Profile via `https://www.googleapis.com/oauth2/v3/userinfo`.
   - Encrypts user credentials into the primary session cookie (`yume_session`).
3. **Multi-Account Storage:**
   The session structure maintains multi-account isolation:
   ```typescript
   interface YumeSessionData {
     activeAccountId: string; // Active Google User Sub
     accounts: Record<string, {
       user: GoogleUserInfo;
       tokens: GoogleTokens; // access_token, refresh_token, expires_at
       addedAt: number;
       updatedAt: number;
     }>;
     version: number;
   }
   ```
4. **Encryption Standard:**
   - Algorithm: `AES-256-GCM` with authenticated data (`authTag`).
   - Key derivation: SHA-256 hash of server-side `SESSION_SECRET`.
   - Initialization vector: 12-byte random IV per serialization.
   - Stored in browser as `HttpOnly`, `SameSite=Lax`, `Secure` cookie.

---

## 4. Dual Recommendation Architecture

Yume separates Long-Form and Shorts recommendation systems into independent pipelines to prevent short-form comedy viewing from polluting long-form editorial discovery:

```text
 ┌─────────────────────────────────────────────────────────────────────────────┐
 │                       DUAL RECOMMENDATION PIPELINES                         │
 │                                                                             │
 │     LONG-FORM PIPELINE (16:9)                    SHORTS PIPELINE (9:16)     │
 │  ┌─────────────────────────────┐              ┌─────────────────────────┐   │
 │  │ Long-Form Interest Profile  │              │  Shorts Interest Profile│   │
 │  │ - Category Affinity Weights │              │  - Swipe-Away Rate      │   │
 │  │ - 30-Day Watch History      │              │  - Dwell Time / Replays │   │
 │  │ - Long-Form Bookmarks       │              │  - Shorts Creator Dwell │   │
 │  │ - Subscribed Channels (+35) │              │  - Loop Completion %    │   │
 │  └──────────────┬──────────────┘              └────────────┬────────────┘   │
 │                 │                                          │                │
 │  ┌──────────────▼──────────────┐              ┌────────────▼────────────┐   │
 │  │   Long-Form Scorer (50 BL)  │              │   Shorts Scorer (40 BL) │   │
 │  │ - Subscribed Boost (+35)    │              │ - Dwell Duration Score  │   │
 │  │ - Topic Alignment (+30)     │              │ - Loop Replay Boost     │   │
 │  │ - Creator Affinity (+30)    │              │ - Freshness Evaluation  │   │
 │  │ - Watched Penalty (-40)     │              │ - Quick Skip Penalty    │   │
 │  └──────────────┬──────────────┘              └────────────┬────────────┘   │
 │                 │                                          │                │
 │  ┌──────────────▼──────────────┐              ┌────────────▼────────────┐   │
 │  │ 5 Long-Form Curated Shelves │              │  Infinite Vertical Reel │   │
 │  │ (For You, Subs, New, etc.)  │              │  (Swipe Up/Down Native) │   │
 │  └─────────────────────────────┘              └─────────────────────────┘   │
 └─────────────────────────────────────────────────────────────────────────────┘
```

### 4.1 Strict Provenance Contract
Every candidate video produces a traceable [`VideoProvenance`](file:///z:/Yume/src/engine/types.ts) record:
* `isSubscribed`: Boolean verified strictly by exact channel ID in `profile.subscribedChannelIds`.
* `subscriptionBoost`: Exactly $+35.0$ if subscribed; strictly $+0.0$ otherwise.
* `channelAffinityBoost`: Derived only from watch history and saved bookmarks.
* `categoryAffinityBoost`: Derived only from semantic keyword and topic alignment.
* `reasons`: Explicit strings explaining why the video was selected.

---

## 5. Storage & Account Isolation Model

All persistent client-side data is partitioned by `accountId` (`'guest'` or Google Sub ID):

| Subsystem | Storage Mechanism | Partitioned Key Pattern | Contents |
| :--- | :--- | :--- | :--- |
| **Session & Tokens** | HttpOnly Cookie | `yume_session` (AES-256-GCM) | Encrypted Google tokens & active user |
| **OAuth State** | HttpOnly Cookie | `yume_oauth_state` (AES-256-GCM) | PKCE verifier, nonce, returnTo |
| **Feed Cache** | SessionStorage | `yume_rec_cache_v2_<accountId>` | Recommended shelves & provenance map |
| **Recommendation Feedback** | LocalStorage | `yume_rec_feedback_<accountId>` | Not interested, hidden channels, boosted topics |
| **Watch History** | LocalStorage | `yume_watch_history_<accountId>` | Chronological watched items + positions |
| **Bookmarks / Saved** | LocalStorage | `yume_saved_videos_<accountId>` | User saved library videos |
| **Playback Positions** | LocalStorage | `yume_playback_positions_<accountId>` | Resume seconds per video |
| **Recent Searches** | LocalStorage | `yume_recent_searches_<accountId>` | Recent search query strings |
| **Behavioural Telemetry** | IndexedDB / Local | `yume_telemetry_events_<accountId>` | Structured interaction events buffer |
| **Custom Local Playlists** | LocalStorage | `yume_local_playlists_<accountId>` | Custom user playlists and items |

