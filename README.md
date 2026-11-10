# YUME (夢) — Premium Editorial YouTube Client

A standalone, mobile-first YouTube web client with a cinematic editorial aesthetic, built primarily for Android users accessing it through Brave browser.

---

## Highlights & Features

- **Cinematic Editorial Design:** 
  - Monochromatic palette with rich dark surfaces (`#191919`, `#222222`), elegant borders (`#333333`), and vivid orange accents (`#FF5F1F`).
  - Large 16:9 cinematic video cards with rounded corners (`15px`) and minimal clutter.
  - Inter typography with refined hierarchy and whitespace.

- **Responsive Multi-Column & Mobile-First:**
  - Responsive multi-column editorial feed on desktop and tablet screens (`1` column on mobile, `2` on tablet, `3–4` on desktop).
  - Designed to look and feel like a native Android application in Brave browser.
  - Safe-area inset aware bottom navigation with high-contrast active states.
  - Supports PWA installation (Add to Home screen) for a standalone window.
  - Synchronized `navigator.mediaSession` for lock-screen controls and notification drawer playback controls.

- **Main Screens:**
  1. **Home Feed:** Personalized editorial discovery engine structured into 5 curated shelves (*For You, From Your Subscriptions, Discover Something New, Continue Watching, Explore Topics*), with multi-factor affinity scoring, cross-shelf deduplication, creator diversity limits, and instant recommendation feedback (*More like this, Not interested, Hide channel*).
  2. **Subscriptions:** Dedicated subscriptions hub featuring a channel avatar strip, full subscribed channels directory, client-side search/filter, and aggregated reverse-chronological latest uploads feed.
  3. **Search:** Dedicated search screen with recent query history, curated suggestions, mobile-friendly bottom sheet for sort filters (*Relevance, Upload date, View count*), and instant search.
  4. **Video Player:** Integrated official YouTube IFrame Player API with responsive 16:9 view, expandable descriptions, share actions, and related videos with autoplay queue.
  5. **Floating MiniPlayer:** Keeps media playing continuously while you browse through Home, Subscriptions, Search, or Library.
  6. **Library:** Recently watched highlight section, full watch history, saved bookmarks, liked videos, and user playlists with individual video removal and clear history confirmation.

- **Google Multi-Account OAuth & YouTube Integration:**
  - Secure PKCE Authorization Code flow via Vercel Serverless Functions / Vite middleware.
  - Multi-account session management in encrypted `HttpOnly` AES-256-GCM cookies.
  - Smooth account switching and one-click disconnect without losing session state.
  - Complete account isolation for recommendations, feedback, history, and playlists.

- **Hybrid API & Curated Fallback:**
  - Out of the box, Yume launches with a high-definition editorial catalog (no API key required).
  - Connect your official **YouTube Data API v3** key anytime via the in-app Key modal or `.env` file to unlock live YouTube searches and feeds.

---

## Getting Started

### 1. Prerequisites
- **Node.js** (v18+)
- **npm** (v9+)

### 2. Installation
```bash
npm install
```

### 3. Configure API Key (Optional)
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Add your YouTube Data API v3 key:
```env
VITE_YOUTUBE_API_KEY=your_actual_api_key_here
```
*(Alternatively, you can tap the **Key** icon in the app header at any time to paste and validate your API key directly).*

### 4. Run Development Server
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### 5. Accessing on Android with Brave
1. Ensure your phone and development computer are on the same local Wi-Fi network.
2. In your terminal, Vite will display your Network IP (e.g., `http://192.168.1.X:3000`).
3. Open **Brave** on your Android phone and navigate to that address.
4. Tap the three dots (⋮) in Brave and tap **"Install app"** or **"Add to Home screen"**.
5. Yume will launch as a standalone, fullscreen native-like app!

### 6. Production Build
```bash
npm run build
```

---

## Technical Stack

- **Framework:** React 18 + TypeScript
- **Bundler:** Vite 6
- **Styling:** Tailwind CSS (custom editorial theme with vivid orange `#FF5F1F` accents)
- **Icons:** Lucide React
- **APIs:** Official YouTube Data API v3 & YouTube IFrame Player API
- **Persistence:** LocalStorage (History, Bookmarks, Custom Key, Recent Searches)
- **PWA:** Web App Manifest + Service Worker

---

## License
MIT
