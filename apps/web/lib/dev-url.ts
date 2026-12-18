/** A developer portal link: on developer.koba.games in production, /developer/... locally. */
export function devUrl(path = "/") {
  const dev = process.env.DEVELOPER_URL;
  return dev ? `${dev.replace(/\/$/, "")}${path}` : `/developer${path === "/" ? "" : path}`;
}

/** Base URL of the public API as developers call it. */
export function apiBase() {
  const dev = process.env.DEVELOPER_URL;
  return dev ? dev.replace(/\/$/, "") : `${(process.env.WEB_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api`;
}

/** Sign-in goes through the main site (Discord's redirect URL is registered there). */
export function devLogin(next: string, provider?: string | null) {
  const q = new URLSearchParams({ next: `/developer${next}` });
  // The KOBA app's "Continue with Discord / Xbox" buttons go straight to that provider instead of the /login picker.
  if (provider === "discord") return `${process.env.WEB_URL ?? ""}/api/auth/login?provider=discord&${q}`;
  if (provider === "xbox" && process.env.XBOX_CLIENT_ID && process.env.XBOX_CLIENT_SECRET) return `${process.env.WEB_URL ?? ""}/api/xbox/login?${q}`;
  return `${process.env.WEB_URL ?? ""}/login?${q}`;
}

/** Android app ids for the KOBA app's return addresses: Expo Go (testing) and the store app. */
const APP_PACKAGES: Record<string, string> = { exp: "host.exp.exponent", exps: "host.exp.exponent", koba: "games.koba.app" };

/**
 * The way back into the KOBA app after sign-in. Chrome on Android won't open koba:// or exp:// from a redirect, but
 * it does open intent://...;scheme=...;package=...;end, which names the app. Other phones get the plain address.
 */
export function appLink(address: string, userAgent: string) {
  if (!/Android/i.test(userAgent)) return address;
  const m = /^([a-z]+):\/\/(.*)$/.exec(address);
  const pkg = m ? APP_PACKAGES[m[1]!] : undefined;
  if (!m || !pkg) return address;
  return `intent://${m[2]}#Intent;scheme=${m[1]};package=${pkg};end`;
}
