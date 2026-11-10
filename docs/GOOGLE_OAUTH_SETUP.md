# Yume (夢) — Google Account & YouTube Integration Guide

This document describes the architecture, security model, setup steps, and verification procedures for Yume V6's Google Account and authenticated YouTube integration.

---

## 1. Security Architecture

Yume implements Google OAuth 2.0 with **Authorization Code flow + PKCE (Proof Key for Code Exchange, RFC 7636)** and a zero-trust client token model.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           BROWSER (YUME CLIENT)                         │
│                                                                         │
│  [ Sign in with Google ]                                                │
│         │                                                               │
│         ▼                                                               │
│  GET /api/auth/login ──────────┐                                        │
│                                │                                        │
│                                ▼                                        │
│  Redirect to Google Consent ◄──┤ (HttpOnly cookie: yume_oauth_state)    │
│  (code_challenge + S256)       │ (Contains state & code_verifier)       │
│         │                      │                                        │
└─────────┼──────────────────────┼────────────────────────────────────────┘
          │                      │
          ▼                      │
   GOOGLE ACCOUNTS               │
   OAuth 2.0 Consent             │
          │                      │
          ▼                      │
┌────────────────────────────────┼────────────────────────────────────────┐
│   BACKEND / SERVERLESS ROUTE   │                                        │
│                                ▼                                        │
│  GET /api/auth/callback?code=...&state=...                              │
│                                                                         │
│  1. Verifies state against yume_oauth_state cookie                      │
│  2. Retrieves PKCE code_verifier                                        │
│  3. POST https://oauth2.googleapis.com/token (code + code_verifier)     │
│  4. Fetches Google User Profile (/oauth2/v3/userinfo)                   │
│  5. Fetches primary YouTube Channel (/youtube/v3/channels?mine=true)    │
│  6. Encrypts session via AES-256-GCM into yume_session HttpOnly cookie  │
│  7. Clears temporary yume_oauth_state cookie                            │
│  8. Redirects browser back to /?auth=success                            │
└─────────────────────────────────────────────────────────────────────────┘
```

### Key Security Safeguards

1. **Zero Client-Side Token Storage**:
   - Access tokens and refresh tokens are **never stored in `localStorage`**, `sessionStorage`, or exposed in JavaScript window globals.
   - Tokens reside exclusively inside the server-managed, **`HttpOnly`**, **`SameSite=Lax`**, **`Secure`** cookie (`yume_session`).
2. **Client Secret Confidentiality**:
   - `GOOGLE_CLIENT_SECRET` is never embedded into client code or bundled by Vite (omits `VITE_` prefix). It is accessed exclusively by serverless route handlers in Node.js.
3. **PKCE Protection**:
   - Even if the authorization code were intercepted, it cannot be exchanged without the high-entropy `code_verifier` stored in the HttpOnly cookie.
4. **State Parameter (Anti-CSRF)**:
   - High-entropy random nonces are checked on callback. Tampered or mismatched requests are rejected.
5. **Multi-Account Session Support**:
   - The encrypted session cookie supports multiple authenticated Google accounts. Users can switch between accounts seamlessly via `/api/auth/switch` without losing session state.
6. **Graceful Token Refresh**:
   - If an access token expires, serverless routes transparently refresh it using Google's token endpoint and refresh token before proxying the request to YouTube Data API.
7. **Clean Disconnect & Revocation**:
   - Disconnecting an account immediately calls Google's revocation endpoint (`https://oauth2.googleapis.com/revoke?token=...`) to invalidate the grant on Google's servers.

---

## 2. Google Cloud Console Setup (Step-by-Step)

To connect real Google accounts to Yume, follow these steps in the Google Cloud Console:

### Step 1: Create a Project
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Click the project dropdown in the top bar and select **New Project**.
3. Name your project (e.g., `Yume YouTube Client`) and click **Create**.

### Step 2: Enable the YouTube Data API v3
1. In the sidebar, navigate to **APIs & Services** > **Library**.
2. Search for `YouTube Data API v3`.
3. Select it and click **Enable**.

### Step 3: Configure the OAuth Consent Screen
1. Go to **APIs & Services** > **OAuth consent screen**.
2. Select **External** user type and click **Create**.
3. Fill in the App Information:
   - **App name**: `Yume`
   - **User support email**: Your email address
   - **Developer contact information**: Your email address
4. Click **Save and Continue**.
5. In the **Scopes** step, click **Add or Remove Scopes** and select:
   - `.../auth/userinfo.email`
   - `.../auth/userinfo.profile`
   - `openid`
   - `https://www.googleapis.com/auth/youtube.readonly`
6. Click **Update** and **Save and Continue**.
7. If the app is in *Testing* status, add your Google account email under **Test users**.

### Step 4: Create OAuth 2.0 Credentials
1. Go to **APIs & Services** > **Credentials**.
2. Click **Create Credentials** > **OAuth client ID**.
3. Select Application type: **Web application**.
4. Set Name: `Yume Web Client`.
5. Under **Authorized JavaScript origins**, add:
   - `http://localhost:3000`
   - `http://127.0.0.1:3000`
   - `https://your-app.vercel.app` (when deploying to Vercel)
6. Under **Authorized redirect URIs**, add:
   - `http://localhost:3000/api/auth/callback`
   - `http://127.0.0.1:3000/api/auth/callback`
   - `https://your-app.vercel.app/api/auth/callback`
7. Click **Create**.
8. Copy the **Client ID** and **Client Secret**.

---

## 3. Environment Configuration

Create or update your `.env` file in the project root:

```env
# Google OAuth 2.0 Credentials
GOOGLE_CLIENT_ID=xxxxxxxxxxxx-xxxxxxxxxxxxxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxxxxxxxxxxxxxxxxxx

# Session encryption secret (AES-256-GCM)
SESSION_SECRET=a_very_secure_random_key_of_at_least_32_characters

# Base URL (default is http://localhost:3000 in local dev)
APP_URL=http://localhost:3000

# Optional: Public YouTube Data API v3 key for unauthenticated search
VITE_YOUTUBE_API_KEY=your_api_key_here
```

---

## 4. Verified API Operations

| Endpoint | Method | Scope / Auth | Description |
|---|---|---|---|
| `/api/auth/session` | `GET` | Public | Returns current authenticated user and connected accounts (no tokens). |
| `/api/auth/login` | `GET` | Public | Initiates PKCE OAuth flow and redirects to Google Consent. |
| `/api/auth/callback` | `GET` | Public | Validates PKCE and state, exchanges code for tokens, sets encrypted session cookie. |
| `/api/auth/switch` | `POST` | Authenticated | Switches active account in multi-account session. |
| `/api/auth/logout` | `POST` | Authenticated | Clears active account or all accounts from session cookie. |
| `/api/auth/disconnect` | `POST` | Authenticated | Revokes OAuth grant with Google and clears session. |
| `/api/youtube/subscriptions` | `GET` | `youtube.readonly` | Fetches authenticated user's subscribed channels. |
| `/api/youtube/playlists` | `GET` | `youtube.readonly` | Fetches authenticated user's playlists. |
| `/api/youtube/playlist-items` | `GET` | `youtube.readonly` | Fetches videos inside a specified playlist (`?playlistId=...`). |
| `/api/youtube/liked` | `GET` | `youtube.readonly` | Fetches authenticated user's liked videos (`myRating=like`). |
| `/api/youtube/channel` | `GET` | `youtube.readonly` | Fetches authenticated user's primary channel identity. |

