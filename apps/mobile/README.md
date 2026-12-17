# KOBA app (iPhone and Android)

Expo (React Native) app for KOBA players: KOBA Score and rankings, KOBA maps for any seed, and KOBA direct
messages (the same inbox as koba.games and Rivals). It talks to the public API on the developer site
(`https://developer-beta.koba.games/v1/...`) and signs in with **Login with KOBA** (PKCE, client id `koba-app`,
built into the server, nothing to register).

This folder is **not** part of the pnpm workspace: React Native wants a plain `node_modules`, so it installs with npm.

## Preview on your phone with Expo Go

1. On the phone, install **Expo Go** from the App Store or Google Play.
2. On the computer (needs Node.js 20 or newer):

   ```bash
   git clone https://github.com/smking89/koba-platform-new.git   # once
   cd koba-platform-new
   git pull
   cd apps/mobile
   npm install
   npm run phone        # = npx expo start --tunnel
   ```

   The first time, it may ask to install `@expo/ngrok`: answer **y**.
3. A QR code appears in the terminal.
   - **Android:** open Expo Go and tap **Scan QR code**.
   - **iPhone:** open the normal Camera app, point it at the QR code and tap the banner.
4. The KOBA app opens inside Expo Go. Save a file on the computer and the phone updates by itself.
   Stop it with **Ctrl+C**.

`--tunnel` works even when the phone and computer are on different networks. On the same Wi-Fi,
`npx expo start` (no tunnel) is faster.

## Settings

- `EXPO_PUBLIC_KOBA_API`: API site, default `https://developer-beta.koba.games`.
- Server side: `KOBA_APP_EXPO_GO=off` stops Login with KOBA from returning to Expo Go addresses. Set it once the
  store apps ship (they come back on `koba://auth`).

## Looks

Same tokens as the website: navy `#050d22`, KOBA red `#f80801`, gold `#ffc531`, Chakra Petch / Roboto / Lilita One,
blue glossy cards, pill buttons that press in, gold shiny tab icons (red when open). Every screen sits on the
KOBA background: the navy glow picture with the diamonds pattern tiled on top (`assets/bg-tall.webp` +
`assets/diamonds.png`, the website's `public/bg/bg-tall.webp` and `weave.png`).
