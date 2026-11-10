# YUME (夢) — Security Architecture & Threat Model

**Document Version:** 1.0.0  
**Classification:** Public Engineering Specification  
**Status:** Implemented & Verified in Production Baseline

---

## 1. Security Philosophy & Principles

Yume is built on the principle of **Zero-Trust Client Architecture**:
1. **Never Trust the Browser with Secrets:** The frontend single-page application is treated as an untrusted public environment. Sensitive credentials (Google Client Secret, OAuth Refresh Tokens, raw Access Tokens) are **never** delivered to the browser or stored in `localStorage` / `sessionStorage`.
2. **Authenticated Symmetric Encryption:** All persisted session credentials live in client cookies protected by authenticated `AES-256-GCM` encryption.
3. **Partitioned Client Storage:** All client-side storage keys (watch history, saved videos, playback positions, search queries, custom playlists, telemetry events) are strictly namespaced by authenticated account ID.
4. **Deterministic Identity Matching:** Account subscription boosts are awarded strictly via exact YouTube channel ID matching, eliminating impersonation or name-spoofing vectors.

---

## 2. Authentication & Credential Architecture

```
┌─────────────────┐             ┌─────────────────────┐             ┌──────────────────┐
│ User Browser    │             │ Vercel Serverless   │             │ Google OAuth 2.0 │
│ (Untrusted)     │             │ (Trusted Backend)   │             │ (Identity Auth)  │
└────────┬────────┘             └──────────┬──────────┘             └────────┬─────────┘
         │                                 │                                 │
         │ 1. GET /api/auth/login          │                                 │
         │────────────────────────────────>│ Generate PKCE verifier          │
         │                                 │ & anti-CSRF state nonce         │
         │ 2. Redirect to Google Auth URL  │                                 │
         │<────────────────────────────────│                                 │
         │                                                                   │
         │ 3. User authenticates & consents                                  │
         │──────────────────────────────────────────────────────────────────>│
         │                                                                   │
         │ 4. Redirect to /api/auth/callback?code=...&state=...              │
         │────────────────────────────────>│ 5. POST /oauth2/v4/token        │
         │                                 │   (exchange code + verifier)    │
         │                                 │────────────────────────────────>│
         │                                 │                                 │
         │                                 │ 6. Access & Refresh Tokens      │
         │                                 │<────────────────────────────────│
         │                                 │                                 │
         │                                 │ Encrypt payload via AES-256-GCM │
         │ 7. Set-Cookie: yume_session=... │                                 │
         │    (HttpOnly, Secure, Lax)      │                                 │
         │<────────────────────────────────│                                 │
```

### A. PKCE (Proof Key for Code Exchange)
- Implemented with **SHA-256** challenge computation.
- Prevents authorization code interception attacks on public redirect URIs.
- State nonce validated on callback to prevent Cross-Site Request Forgery (CSRF).

### B. AES-256-GCM Cookie Encryption
- Tokens are encrypted using symmetric `AES-256-GCM` with a 12-byte initialization vector (IV) and a 16-byte authentication tag.
- If an attacker tampers with the ciphertext, decryption fails immediately and the session is rejected.
- Cookie flags:
  - `HttpOnly: true` (Inaccessible to JavaScript; prevents XSS session theft)
  - `Secure: true` (Transmitted only over HTTPS in production)
  - `SameSite: Lax` (Defends against third-party cross-site request attacks)

### C. Automatic Token Refresh & Rotation
- When an access token nears expiration (<5 minutes remaining), the serverless proxy automatically uses the stored refresh token to obtain a fresh access token from Google, re-encrypts the session, and updates the cookie transparently.

---

## 3. Storage Partitioning & Multi-Account Privacy

To guarantee complete privacy between different Google accounts and Guest mode on the same device, client-side storage keys are strictly partitioned:

| Data Type | Storage Key Format | Isolation Guarantee |
| :--- | :--- | :--- |
| **Watch History** | `yume_watch_history_${accountId}` | Zero history bleed across accounts |
| **Saved Videos / Bookmarks** | `yume_saved_videos_${accountId}` | Private bookmarks per account |
| **Playback Resume Positions** | `yume_playback_positions_${accountId}` | Resume progress isolated per user |
| **Recent Searches** | `yume_recent_searches_${accountId}` | Private search history per account |
| **Custom Playlists** | `yume_playlists_${accountId}` | Local playlists isolated per account |
| **Telemetry & Engagement Events** | `yume_telemetry_${accountId}` | Behavioural model isolated per account |
| **Recommendation Tuning & Feedback** | `yume_rec_feedback_${accountId}` | Feedback preferences isolated per account |

### Legacy Migration
When upgrading from unpartitioned legacy releases, pre-existing records under static keys (`yume_watch_history`, `yume_saved_videos`, etc.) are automatically migrated to the `guest` namespace, preserving user data without exposing it to authenticated profiles.

---

## 4. Subsystem Isolation: Long-Form vs. Shorts

The recommendation ecosystem enforces strict cross-profile isolation:
- **Long-Form Telemetry:** Scoped to `surface: 'long_form'`. Powers long-form category weights and channel affinities.
- **Shorts Telemetry:** Scoped to `surface: 'shorts'`. Powers `ShortsInterestProfile` with vertical dwell and swipe-away rates.
- **Zero Bleed:** Rapidly swiping vertical Shorts does not degrade or skew editorial long-form recommendations on the Home feed, and vice versa.

---

## 5. Provenance & Subscription Integrity

The recommendation engine defends against recommendation hijacking and false subscription matching:
- **Exact Channel ID Verification:** A channel is only awarded the `+35` subscription affinity boost if its YouTube Channel ID (`UC...`) exists within the authenticated user's verified subscription list.
- **Zero Inferred Subscriptions:** Subscription status is never inferred from channel names, video titles, category affinities, or watch history. Impostor or parody channels with matching titles are rejected.

---

## 6. HTTP Security Headers

Production HTTP response headers configured via `vercel.json`:

```http
X-Content-Type-Options: nosniff
X-Frame-Options: SAMEORIGIN
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

- **`X-Content-Type-Options: nosniff`:** Prevents MIME-type sniffing attacks.
- **`X-Frame-Options: SAMEORIGIN`:** Protects against UI redressing / clickjacking while permitting official YouTube iframe player interactions.
- **`Referrer-Policy: strict-origin-when-cross-origin`:** Protects sensitive URLs and query parameters from leaking across third-party origins.
- **`Permissions-Policy`:** Restricts browser access to camera, microphone, and geolocation APIs.

