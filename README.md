# Tunes

A Spotify-style music player PWA for iPhone. Point it at a Google Drive folder and it syncs those songs onto the phone so they play offline. Anyone can use it by connecting their own Drive. Hosting is free on Cloudflare Pages.

- **Drive is the source of truth.** Add, rename or delete songs in Drive and the app catches up the next time it opens online. Sub-folders show up as folders in the library.
- **Offline:** audio is stored in the browser's IndexedDB. Playlists sync across devices through Drive's hidden app-data folder.
- **Playback:** shuffle, repeat, queue, lock-screen and AirPods controls, and background play.
- **Listening stats:** every listen is recorded on the device: song, when, time played, how it ended, where it was played from, and whether shuffle was on. Listens back up to the app-data folder as one `listens-YYYY-MM.json` file per month. There's no stats screen yet. See `src/lib/stats.ts`.
- **Metadata:** ID3 tags when present. Otherwise the app parses `Artist - Title (Official Video).mp3` style filenames.

## One-time setup

### 1. Google Cloud (free)
1. Create a project at https://console.cloud.google.com and enable the **Google Drive API**.
2. **OAuth consent screen**: set user type to *External*. Add the scopes `.../auth/drive.readonly` and `.../auth/drive.appdata`.
3. **Publishing status → Publish app** (*In production*). Without verification, users see a "Google hasn't verified this app" screen (Advanced → Go to Tunes), and the app is capped at 100 users. If you stay in *Testing*, only listed test users can sign in, and they have to sign in again every 7 days.
4. **Credentials → Create OAuth client ID → Web application.** Add these authorized redirect URIs:
   - `https://<your-project>.pages.dev/api/auth/callback`
   - `http://localhost:8788/api/auth/callback` (for local testing)

### 2. Cloudflare Pages (free)
```bash
npm install
npx wrangler login
npm run deploy            # builds and deploys to https://tunes.pages.dev (or the name you choose)
```
In the Cloudflare dashboard, go to Pages → tunes → Settings → Variables and Secrets and add these, then redeploy:
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET` (any long random string).

You can instead connect the GitHub repo in the Pages dashboard, with build command `npm run build` and output directory `dist`.

### 3. iPhone
Open the site in **Safari**, tap Share → **Add to Home Screen**, open Tunes from the Home Screen, tap **Connect Google Drive**, and pick your music folder.

## Getting songs in
- Point your YouTube downloader's Drive upload at the same folder, or drop files into it from anywhere (Drive app, web, desktop).
- The app syncs when it opens, when it comes back online, when you return to it after 10+ minutes, or from Settings → Sync now.

## Development
```bash
cp .dev.vars.example .dev.vars   # fill in real values
npm run dev       # UI only (Vite, no auth endpoints)
npm run preview   # build + Pages Functions on http://localhost:8788
npm test
```

## Layout
- `functions/api/auth/*`: OAuth login, callback, token refresh and logout. The refresh token lives in an encrypted HttpOnly cookie.
- `src/lib`: Drive client, IndexedDB, metadata, filename parsing.
- `src/store`: library sync, player engine (queue, shuffle, Media Session), navigation.
- `src/screens`, `src/components`: UI.
