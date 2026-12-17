/**
 * Where the app talks to. The KOBA API and "Login with KOBA" live on the developer site.
 * Beta by default; set EXPO_PUBLIC_KOBA_API to point the app somewhere else (for example the live site).
 */
export const API_BASE = (process.env.EXPO_PUBLIC_KOBA_API ?? "https://developer-beta.koba.games").replace(/\/$/, "");

/** KOBA's own app id for Login with KOBA. It is public (the app uses PKCE, never a secret). */
export const CLIENT_ID = "koba-app";

export const SCOPES = "identify rank messages astro";

export const FOOTER = "© 2026 KOBA. All rights reserved.";
