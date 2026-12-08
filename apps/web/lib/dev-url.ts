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
export function devLogin(next: string) {
  return `${process.env.WEB_URL ?? ""}/api/auth/login?${new URLSearchParams({ next: `/developer${next}` })}`;
}
