import { createHash } from "node:crypto";
import { MAP_STYLES, renderMapPng, type MapStyle } from "@kobabot/core";
import { MAP_PRESETS } from "@kobabot/core/map-tools";
import { SEED_MAX, WORLD_SIZES } from "@kobabot/core/tools";

/** Reads and checks map API query values. Returns an error message when one is wrong. */
export function mapQuery(q: URLSearchParams) {
  const seed = Number(q.get("seed"));
  const size = Number(q.get("size") ?? 3500);
  const px = Number(q.get("px") ?? 512);
  const style = (q.get("style") ?? "ingame") as MapStyle;
  const preset = q.get("preset") ?? "default";
  if (!Number.isInteger(seed) || seed < 1 || seed > SEED_MAX) return { error: `seed must be a whole number from 1 to ${SEED_MAX}.` } as const;
  if (!WORLD_SIZES.includes(size)) return { error: `size must be one of ${WORLD_SIZES.join(", ")}.` } as const;
  if (![256, 512].includes(px)) return { error: "px must be 256 or 512." } as const;
  if (!MAP_STYLES.some((s) => s.id === style)) return { error: `style must be one of ${MAP_STYLES.map((s) => s.id).join(", ")}.` } as const;
  if (!MAP_PRESETS.some((p) => p.id === preset)) return { error: `preset must be one of ${MAP_PRESETS.map((p) => p.id).join(", ")}.` } as const;
  return { seed, size, px, style, preset, grid: q.get("grid") !== "0" } as const;
}

// Small in-memory cache and a per-address limit, so the free API stays fast and fair.
const cache = new Map<string, Awaited<ReturnType<typeof renderMapPng>>>();
const hits = new Map<string, { n: number; reset: number }>();
export const MAP_API_PER_MINUTE = 20;

export function overLimit(ip: string) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    if (hits.size > 5000) hits.clear();
    return false;
  }
  return ++h.n > MAP_API_PER_MINUTE;
}

export async function cachedMap(q: Exclude<ReturnType<typeof mapQuery>, { error: string }>, mark?: Parameters<typeof renderMapPng>[0]["mark"]) {
  const key = JSON.stringify([q, mark ? [mark.style, createHash("sha256").update(mark.png).digest("hex")] : null]);
  const hit = cache.get(key);
  if (hit) return hit;
  const r = await renderMapPng({ ...q, mark });
  cache.set(key, r);
  if (cache.size > 60) cache.delete(cache.keys().next().value!);
  return r;
}
