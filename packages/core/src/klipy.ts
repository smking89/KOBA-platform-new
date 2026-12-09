/**
 * KLIPY (klipy.com): GIFs and stickers for direct messages.
 *
 * The API key sits in the URL path (https://api.klipy.com/api/v1/<key>/gifs/search), so every call goes
 * through KOBA's server and the key never reaches a browser. Players are sent to KLIPY as a hash, never
 * their Discord id. KLIPY's terms ask for KLIPY branding wherever its pictures are picked ("Powered by KLIPY").
 */
import { createHash } from "node:crypto";

export type KlipyKind = "gif" | "sticker";
export interface KlipyItem {
  kind: KlipyKind;
  slug: string;
  title: string;
  /** Small picture for the picker grid. */
  preview: string;
  /** The picture shown in the chat. */
  url: string;
  width: number;
  height: number;
}

const BASE = "https://api.klipy.com/api/v1";
const SEGMENT: Record<KlipyKind, string> = { gif: "gifs", sticker: "stickers" };

export function klipyConfigured(env: Record<string, string | undefined> = process.env) {
  return Boolean(env.KLIPY_API_KEY?.trim());
}

/** A stable id for KLIPY's "recent" and per-user features that doesn't reveal the Discord id. */
export function klipyCustomerId(userId: string, env: Record<string, string | undefined> = process.env) {
  return createHash("sha256").update(`klipy:${env.SESSION_SECRET ?? ""}:${userId}`).digest("hex").slice(0, 32);
}

/** Only pictures served by KLIPY may be put in a message. */
export function isKlipyUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && (u.hostname === "klipy.com" || u.hostname.endsWith(".klipy.com"));
  } catch {
    return false;
  }
}

type Rendition = { url?: string; width?: number; height?: number };
type RawItem = { type?: string; slug?: string; title?: string; file?: Record<string, Record<string, Rendition>>; files?: Record<string, Rendition> };

const pick = (r: Rendition | undefined) => (r?.url && isKlipyUrl(r.url) ? r : null);

/** KLIPY items come in sizes (hd/md/sm/xs) and formats (webp/gif/mp4). Takes webp, then gif. Ads and odd rows are skipped. */
export function parseKlipyItem(kind: KlipyKind, raw: RawItem): KlipyItem | null {
  if (!raw?.slug || (raw.type && raw.type === "ad")) return null;
  const size = (s: string) => pick(raw.file?.[s]?.webp) ?? pick(raw.file?.[s]?.gif);
  const flat = pick(raw.files?.webp) ?? pick(raw.files?.gif);
  const main = size("md") ?? size("hd") ?? size("sm") ?? flat;
  const small = size("sm") ?? size("xs") ?? main;
  if (!main || !small) return null;
  return {
    kind,
    slug: String(raw.slug).slice(0, 120),
    title: String(raw.title ?? "").slice(0, 120),
    preview: small.url!,
    url: main.url!,
    width: Math.max(1, Math.round(Number(main.width) || 200)),
    height: Math.max(1, Math.round(Number(main.height) || 200)),
  };
}

async function call(path: string, init: { method?: string; query?: Record<string, string>; body?: unknown } = {}) {
  const key = process.env.KLIPY_API_KEY?.trim();
  if (!key) throw new Error("KLIPY_API_KEY is not set");
  const url = new URL(`${BASE}/${encodeURIComponent(key)}/${path}`);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(8_000),
  });
  // Never log the URL: it holds the key.
  if (!res.ok) throw new Error(`KLIPY ${path.split("/")[0]} answered ${res.status}`);
  return res.json() as Promise<{ result?: boolean; data?: { data?: RawItem[]; has_next?: boolean } }>;
}

/** Search, or trending when `q` is empty. Kept to PG-13. */
export async function klipySearch(kind: KlipyKind, q: string, userId: string, page = 1): Promise<{ items: KlipyItem[]; hasNext: boolean }> {
  const query = q.trim().slice(0, 50);
  const json = await call(`${SEGMENT[kind]}/${query ? "search" : "trending"}`, {
    query: {
      ...(query ? { q: query } : {}),
      per_page: "24",
      page: String(Math.max(1, Math.min(20, Math.floor(page) || 1))),
      rating: "pg-13",
      customer_id: klipyCustomerId(userId),
      locale: "en_US",
    },
  });
  const rows = Array.isArray(json.data?.data) ? json.data!.data! : [];
  return { items: rows.map((r) => parseKlipyItem(kind, r)).filter((x): x is KlipyItem => x !== null), hasNext: Boolean(json.data?.has_next) };
}

/** Tells KLIPY a picture was sent (their share trigger, which improves results). Best effort. */
export async function klipyShared(kind: KlipyKind, slug: string, userId: string) {
  if (!klipyConfigured()) return;
  await call(`${SEGMENT[kind]}/${encodeURIComponent(slug)}/share`, { method: "POST", body: { customer_id: klipyCustomerId(userId) } }).catch(() => null);
}

/** Passes a player's report of a picture on to KLIPY. Best effort. */
export async function klipyReport(kind: KlipyKind, slug: string, userId: string, reason: string) {
  if (!klipyConfigured()) return;
  await call(`${SEGMENT[kind]}/${encodeURIComponent(slug)}/report`, { method: "POST", body: { reason: reason.slice(0, 200), customer_id: klipyCustomerId(userId) } }).catch(() => null);
}
