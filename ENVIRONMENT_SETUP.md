# YUME (夢) — Environment & Local Setup Guide

**Codebase:** `Z:\Yume`  
**Runtime:** Node.js 18.0.0 or higher  
**Package Manager:** npm 9+  
**Target Ports:**  
- Frontend: `http://localhost:3000` (or `http://127.0.0.1:3000`)
- Backend OAuth Callback: `http://localhost:3000/api/auth/callback`

---

## 1. Quick Start

```bash
# 1. Clone repository and navigate to root
cd z:\Yume

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env

# 4. Start the development server
npm run dev
```

The application will be live at `http://localhost:3000`.

---

## 2. Environment Variables Reference

Create a `.env` file in the project root with the following keys:

```ini
# ==============================================================================
# YUME (夢) ENVIRONMENT CONFIGURATION
# ==============================================================================

# ------------------------------------------------------------------------------
# 1. Google Cloud Web OAuth 2.0 Credentials (REQUIRED FOR GOOGLE LOGIN)
# ------------------------------------------------------------------------------
# Obtain from: https://console.cloud.google.com/apis/credentials
# Ensure redirect URI includes: http://localhost:3000/api/auth/callback
GOOGLE_CLIENT_ID="your_google_client_id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your_google_client_secret"

# ------------------------------------------------------------------------------
# 2. Session Encryption Key (REQUIRED FOR AES-256-GCM COOKIE ENCRYPTION)
# ------------------------------------------------------------------------------
# Must be exactly 32 bytes (64 hex characters). Generate with:
# node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# OR openssl rand -hex 32
SESSION_SECRET="e93b160b79872e4315263a0bbcd334e2fca9b19dfa98e57303c00424bb6bfa6b"

# ------------------------------------------------------------------------------
# 3. YouTube Data API v3 Browser Key (REQUIRED FOR PUBLIC VIDEO DISCOVERY)
# ------------------------------------------------------------------------------
# Standard Google API Key with YouTube Data API v3 enabled.
VITE_YOUTUBE_API_KEY="your_youtube_data_api_v3_browser_key"

# ------------------------------------------------------------------------------
# 4. Canonical Application URL (OPTIONAL FOR LOCAL DEV; REQUIRED FOR PRODUCTION)
# ------------------------------------------------------------------------------
# Used to compute callback URLs and CORS origins dynamically.
APP_URL="http://localhost:3000"
```

---

## 3. Generating Secure Secrets

### AES-256-GCM Session Secret (`SESSION_SECRET`)
The backend uses AES-256-GCM authenticated symmetric encryption to secure access and refresh tokens inside the user's `yume_session` cookie. The secret **must** be a 64-character hexadecimal string.

Generate via Node.js:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Generate via OpenSSL:
```bash
openssl rand -hex 32
```

---

## 4. Local Development Architecture & Backend Proxy

In local development, Vite provides the development web server on port 3000.

Vite is configured in `vite.config.ts` to automatically handle API routes or proxy to local serverless functions:
- Requests to `/api/auth/*` and `/api/youtube/*` are resolved locally through custom Vite middleware or Vercel CLI emulation (`vercel dev`).
- The development server supports hot module replacement (HMR), TypeScript compilation, and Tailwind CSS live rebuilds.

### Running with Vercel CLI Emulation (Optional)
If you wish to test Vercel Serverless Functions in an exact Node.js serverless environment locally:
```bash
npm install -g vercel
vercel dev --listen 3000
```

---

## 5. Verification Commands

Run the test suite and production build locally:

```bash
# Run all intelligence and isolation test suites
npx tsx tests/intelligence/storageIsolation.test.ts
npx tsx tests/intelligence/contentClassification.test.ts
npx tsx tests/intelligence/telemetry.test.ts
npx tsx tests/intelligence/shortsEcosystem.test.ts
npx tsx tests/intelligence/playlistManagement.test.ts
npx tsx tests/intelligence/subscriptionMatching.test.ts
npx tsx tests/intelligence/analytics.test.ts

# Run production build and TypeScript check
npm run build
```

