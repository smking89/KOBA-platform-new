/**
 * The sign-in cookie must reach the developer portal too (developer.koba.games, developer-beta.koba.games), or the
 * portal sends people back to Discord forever. COOKIE_DOMAIN wins; otherwise the shared parent of WEB_URL and
 * DEVELOPER_URL (beta.koba.games + developer-beta.koba.games -> .koba.games).
 */
export function cookieDomain(env: Record<string, string | undefined> = process.env): string | undefined {
  if (env.COOKIE_DOMAIN) return env.COOKIE_DOMAIN;
  if (!env.WEB_URL || !env.DEVELOPER_URL) return undefined;
  try {
    const a = new URL(env.WEB_URL).hostname.split(".").reverse();
    const b = new URL(env.DEVELOPER_URL).hostname.split(".").reverse();
    const shared: string[] = [];
    for (let i = 0; i < Math.min(a.length, b.length) && a[i] === b[i]; i++) shared.push(a[i]!);
    // Needs at least name + top level (koba.games), never a bare "games" or an IP address.
    if (shared.length < 2 || /^\d+$/.test(shared[0]!)) return undefined;
    return `.${shared.reverse().join(".")}`;
  } catch {
    return undefined;
  }
}
