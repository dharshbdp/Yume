# YUME (夢)

YUME is a mobile-first YouTube client for finding your next long watch. Its home feed draws on your subscriptions, viewing history, and feedback. You can see why a video made the feed, pick up where you left off, or switch to a separate feed for Shorts.

[Open YUME](https://yume-taupe.vercel.app/)

## What you can do

- **Shape your feed.** Choose *More like this*, *Not interested*, or *Hide channel* as you browse. Open the recommendation diagnostics to see which sources contributed videos and how candidates scored.
- **Catch up on subscriptions.** Sign in to browse recent uploads in chronological order, filter by channel, or switch between videos and Shorts.
- **Keep watching while you browse.** Start a video in the YouTube player, adjust playback speed, switch to theater mode, or collapse it into the mini player while you look for something else.
- **Build a library.** Resume videos from your history, save videos for later, and organize them into local playlists. Google sign-in also gives you access to your YouTube playlists and liked videos.

## Run locally

From the project directory, install dependencies with npm and start the Vite development server.

~~~sh
npm ci
npm run dev
~~~

Open [YUME on localhost](http://localhost:3000/). You can try the app before configuring Google sign-in.

### Enable Google sign-in

1. Copy [.env.example](.env.example) to `.env.local`.
2. Enable the YouTube Data API v3 for your Google Cloud project and create an OAuth client of type **Web application**.
3. Set the authorized origin to `http://localhost:3000` and the redirect URI to `http://localhost:3000/api/auth/callback`.
4. In `.env.local`, enter your `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, set a random `SESSION_SECRET` of at least 32 characters, and set `APP_URL=http://localhost:3000`. Restart the dev server.

Use the same origin and port in your browser, `APP_URL`, and Google OAuth settings. YUME requests read-only YouTube access. Playlists you create in YUME are stored locally. See the [Google OAuth setup guide](docs/GOOGLE_OAUTH_SETUP.md) for the full walkthrough.

## Development

The frontend uses React, TypeScript, Vite, and Tailwind CSS. Playback uses the YouTube IFrame Player API. Vite serves the TypeScript handlers in `api/` during development, and Vercel runs them as serverless functions in production.

To type-check the project and build the frontend into `dist/`, run:

~~~sh
npm run build
~~~

See the [architecture overview](ARCHITECTURE.md) for the project layout and the [deployment guide](DEPLOYMENT.md) for hosting and environment settings.

## License

MIT
