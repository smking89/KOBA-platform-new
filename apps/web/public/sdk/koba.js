// KOBA API client for JavaScript (Node 18+, Deno, Bun and browsers). No dependencies.
// Docs: https://developer.koba.games  ·  MIT licence  ·  © 2026 KOBA
// Keep your key on your server: never ship a kb_live_ key to a browser.

export class KobaError extends Error {
  constructor(status, code, message, retryAfter) {
    super(message);
    this.name = "KobaError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export class Koba {
  /**
   * @param {string} key  kb_live_…, kb_test_… or a Login with KOBA access token (kbo_…)
   * @param {{ baseUrl?: string, retries?: number, fetch?: typeof fetch }} [opts]
   */
  constructor(key, opts = {}) {
    if (!key) throw new Error("Pass your KOBA API key");
    this.key = key;
    this.baseUrl = (opts.baseUrl ?? "https://developer.koba.games").replace(/\/$/, "");
    this.retries = opts.retries ?? 2;
    this.fetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /** Low-level call. Retries 429 and 5xx with backoff. */
  async request(method, path, { query, body, raw } = {}) {
    const qs = query ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])) : null;
    const url = `${this.baseUrl}${path}${qs && qs.size ? `?${qs}` : ""}`;
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetch(url, {
        method,
        headers: { authorization: `Bearer ${this.key}`, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) return raw ? res : res.json();
      const retryAfter = Number(res.headers.get("retry-after")) || 0;
      if ((res.status === 429 || res.status >= 500) && attempt < this.retries) {
        await new Promise((r) => setTimeout(r, (retryAfter || 2 ** attempt) * 1000));
        continue;
      }
      let err = { code: "http_" + res.status, message: res.statusText };
      try {
        err = (await res.json()).error ?? err;
      } catch {}
      throw new KobaError(res.status, err.code, err.message, retryAfter);
    }
  }

  /** PNG bytes of a seed map. */
  async mapImage({ seed, size = 4000, px = 512, style, preset, grid } = {}) {
    const res = await this.request("GET", "/v1/maps/render", { query: { seed, size, px, style, preset, grid: grid === false ? 0 : undefined }, raw: true });
    return new Uint8Array(await res.arrayBuffer());
  }
  mapInfo({ seed, size = 4000 }) { return this.request("GET", "/v1/maps/info", { query: { seed, size } }); }
  items({ q, category, limit } = {}) { return this.request("GET", "/v1/items", { query: { q, category, limit } }); }
  skins({ shortname, limit } = {}) { return this.request("GET", "/v1/skins", { query: { shortname, limit } }); }
  killfeedPlaceholders() { return this.request("GET", "/v1/killfeed/placeholders"); }
  rankings({ limit } = {}) { return this.request("GET", "/v1/rankings", { query: { limit } }); }
  player(gamertag) { return this.request("GET", `/v1/rankings/${encodeURIComponent(gamertag)}`); }
  listings({ q, hashtag, sort, limit } = {}) { return this.request("GET", "/v1/market/listings", { query: { q, hashtag, sort, limit } }); }
  server(guildId) { return this.request("GET", `/v1/servers/${encodeURIComponent(guildId)}`); }
  announce(guildId, { message, everyMinutes }) { return this.request("POST", `/v1/servers/${encodeURIComponent(guildId)}/announcements`, { body: { message, everyMinutes } }); }
  me() { return this.request("GET", "/v1/me"); }
}

/**
 * Checks a webhook's KOBA-Signature header (Node). Pass the raw request body as a string.
 * @returns {Promise<boolean>}
 */
export async function verifyWebhook(secret, rawBody, header, now = Math.floor(Date.now() / 1000)) {
  const t = Number(/t=(\d+)/.exec(header ?? "")?.[1]);
  const v1 = /v1=([0-9a-f]{64})/.exec(header ?? "")?.[1];
  if (!t || !v1 || Math.abs(now - t) > 300) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${rawBody}`)));
  const want = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  let diff = want.length ^ v1.length;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0;
}
