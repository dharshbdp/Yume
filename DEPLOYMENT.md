# YUME (夢) — Production Deployment Guide

**Target Environment:** Vercel (Serverless Functions + Static Assets)  
**Client Target:** React 18, TypeScript 5, Vite 6, Tailwind CSS  
**API Engine Target:** Node.js 18+ (Vercel Serverless Runtime)  
**Document Version:** 1.0.0

---

## 1. Architecture Overview

Yume is architected as a hybrid single-page web application (SPA) backed by serverless microservices:

```
┌────────────────────────────────────────────────────────┐
│                   User Browser / PWA                   │
│   (Vite Static Bundle: React 18 + Tailwind CSS + PWA)  │
└───────────────┬────────────────────────▲───────────────┘
                │                        │
       OAuth / API Calls         Hydrated Feed / State
                │                        │
┌───────────────▼────────────────────────┴───────────────┐
│              Vercel Edge / Serverless Layer            │
│  /api/auth/*     -> PKCE OAuth & Session Encryption    │
│  /api/youtube/*  -> Token Refresh & Authenticated APIs │
└───────────────┬────────────────────────▲───────────────┘
                │                        │
       Encrypted Tokens          Google APIs v3
                │                        │
┌───────────────▼────────────────────────┴───────────────┐
│            Google Identity & YouTube Data API          │
└────────────────────────────────────────────────────────┘
```

1. **Frontend Assets (`dist/`):** Compiled by Vite, distributed globally across Vercel's Edge CDN with immutable cache headers for hashed assets.
2. **Backend API (`api/`):** Vercel Serverless Functions handling Google OAuth 2.0 PKCE token exchanges, token rotation, AES-256-GCM cookie session encryption, and YouTube Data API v3 proxying.
3. **Third-Party APIs:** Direct communication with official YouTube IFrame Player API (`www.youtube.com/iframe_api`) and oEmbed resolution.

---

## 2. Prerequisites

Before deploying to production, ensure you have:
1. A **Vercel Account** linked to your Git provider (GitHub, GitLab, or Bitbucket) or Vercel CLI installed (`npm install -g vercel`).
2. A **Google Cloud Project** with the **YouTube Data API v3** enabled.
3. An **OAuth 2.0 Web Client ID** created in the Google Cloud Console.
4. A standard **YouTube API Key** for unauthenticated fallback discovery.

---

## 3. Google Cloud Console Configuration

### A. Enable APIs
1. Navigate to [Google Cloud Console](https://console.cloud.google.com/).
2. Select or create your project.
3. Go to **APIs & Services > Library**.
4. Search for **YouTube Data API v3** and click **Enable**.

### B. Configure OAuth Consent Screen
1. Go to **APIs & Services > OAuth consent screen**.
2. Select **External** (or Internal for Google Workspace domains).
3. Fill in App Name: `Yume`, User support email, and Developer contact information.
4. Add Scopes:
   - `openid`
   - `https://www.googleapis.com/auth/userinfo.email`
   - `https://www.googleapis.com/auth/userinfo.profile`
   - `https://www.googleapis.com/auth/youtube.readonly`
5. Save and continue. Add test users if your app is in "Testing" publishing status.

### C. Create OAuth 2.0 Web Client Credentials
1. Go to **APIs & Services > Credentials**.
2. Click **Create Credentials > OAuth client ID**.
3. Application Type: **Web application**.
4. Name: `Yume Production Client`.
5. **Authorized JavaScript origins:**
   - `http://localhost:3000` (Local Development)
   - `https://<your-project>.vercel.app` (Production)
   - `https://<your-custom-domain.com>` (Custom Domain, if applicable)
6. **Authorized redirect URIs:**
   - `http://localhost:3000/api/auth/callback` (Local Development)
   - `https://<your-project>.vercel.app/api/auth/callback` (Production)
   - `https://<your-custom-domain.com>/api/auth/callback` (Custom Domain, if applicable)
7. Save and record your `Client ID` and `Client Secret`.

---

## 4. Environment Variables Configuration

Set the following environment variables in the Vercel Project Dashboard (**Settings > Environment Variables**):

| Variable Name | Environment | Description | Example / Format |
| :--- | :--- | :--- | :--- |
| `GOOGLE_CLIENT_ID` | Production, Preview, Dev | Google Cloud Web OAuth Client ID | `*.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Production, Preview, Dev | Google Cloud Web OAuth Client Secret | Private string (never expose to client) |
| `SESSION_SECRET` | Production, Preview, Dev | 32-byte hexadecimal AES-256 encryption key | Generated via `openssl rand -hex 32` |
| `VITE_YOUTUBE_API_KEY` | Production, Preview, Dev | YouTube Data API v3 Browser Key | Standard Google API key |
| `APP_URL` | Production | Canonical public URL for OAuth redirect computation | `https://<your-project>.vercel.app` |

> [!IMPORTANT]
> To generate a secure `SESSION_SECRET`:
> ```bash
> openssl rand -hex 32
> ```
> This must be exactly 64 hexadecimal characters (32 bytes).

---

## 5. Deployment Procedures

### Method 1: Git Integration (Recommended)
1. Push your code to the primary branch (`master` or `main`).
2. Import the repository in [Vercel Dashboard](https://vercel.com/new).
3. Vercel automatically detects the project framework as **Vite**:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Install Command:** `npm install`
4. Add the 5 environment variables from Section 4.
5. Click **Deploy**.

### Method 2: Vercel CLI
```bash
# 1. Log in to Vercel
vercel login

# 2. Link your workspace
vercel link

# 3. Pull development environment variables
vercel env pull .env.production.local

# 4. Deploy to production
vercel --prod
```

---

## 6. Routing & Security Validation (`vercel.json`)

The project includes a pre-configured `vercel.json` governing routing, static asset immutability, and HTTP security headers:

```json
{
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/$1" },
    { "source": "/(.*)", "destination": "/index.html" }
  ],
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    },
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "SAMEORIGIN" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=()" }
      ]
    }
  ]
}
```

---

## 7. Post-Deployment Verification Checklist

After deployment succeeds:
- [ ] **SPA Routing:** Visit direct deep paths (e.g. `/`, `/subscriptions`, `/search`, `/library`) and ensure hard-refreshes do not return 404s.
- [ ] **Google OAuth Sign-In:** Click the profile icon, select "Sign in with Google", complete the Google consent screen, and verify successful return to the application.
- [ ] **Session Cookie:** Inspect cookies in browser DevTools:
  - Cookie name: `yume_session`
  - Flags: `HttpOnly: true`, `SameSite: Lax`, `Secure: true`
- [ ] **Subscriptions Retrieval:** Verify that authenticated subscriptions display real channel avatars and latest uploads in the Subscriptions tab.
- [ ] **Multi-Account Switching:** Add a second Google account and verify seamless switching without loss of either session.
- [ ] **Shorts Playback:** Navigate to the Shorts tab, verify vertical playback, swipe navigation, and independent recommendation ranking.
- [ ] **Local Playlists:** Create a custom playlist in the Library tab, add videos, and verify playback order.
- [ ] **Security Headers:** Verify response headers on any page using `curl -I https://<your-project>.vercel.app`:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: SAMEORIGIN`
  - `Referrer-Policy: strict-origin-when-cross-origin`

---

## 8. Rollback Strategy

If an unexpected production defect occurs:
1. In the Vercel Dashboard, navigate to **Deployments**.
2. Select the previous stable deployment.
3. Click the **...** menu and select **Instant Rollback**.
4. Traffic is immediately redirected to the previous build artifact with zero downtime.

