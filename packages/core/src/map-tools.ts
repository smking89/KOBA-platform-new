/**
 * KOBA Maps helpers: terrain presets, the Discover feed and the shape finder. Browser-safe.
 * All of it runs on KOBA's own generator (map-render.ts), never the game's.
 */
import { generateMap, mulberry32 } from "./map-render";
import { SEED_MAX, WORLD_SIZES, defaultGen, type GenValues } from "./tools";

export type MapPreset = { id: string; name: string; about: string; params?: Record<string, number>; oceanLevel?: number };

/** Ready-made terrain settings. Each changes only the settings it names. */
export const MAP_PRESETS: MapPreset[] = [
  { id: "default", name: "Default", about: "The game's own settings." },
  { id: "mountains", name: "Big mountains", about: "Tall ridges inland, good for hidden bases.", params: { "terrain.elevation_mountain": 1.2, "terrain.elevation_hill": 0.8 } },
  { id: "flat", name: "Flat and open", about: "Low hills and long sight lines for PvP.", params: { "terrain.elevation_hill": 0.15, "terrain.elevation_mountain": 0, "terrain.elevation_plain": 0.02 } },
  { id: "snow", name: "Frozen", about: "Mostly snow with a strip of tundra.", params: { "biome.percentage_arid": 0, "biome.percentage_temperate": 0.1, "biome.percentage_tundra": 0.2, "biome.percentage_artic": 0.7 } },
  { id: "desert", name: "Desert world", about: "Sand almost everywhere.", params: { "biome.percentage_arid": 0.8, "biome.percentage_temperate": 0.1, "biome.percentage_tundra": 0.05, "biome.percentage_artic": 0.05 } },
  { id: "green", name: "Green", about: "Temperate forests across most of the map.", params: { "biome.percentage_arid": 0.1, "biome.percentage_temperate": 0.7, "biome.percentage_tundra": 0.1, "biome.percentage_artic": 0.1 } },
  { id: "even", name: "Even biomes", about: "A quarter of each biome.", params: { "biome.percentage_arid": 0.25, "biome.percentage_temperate": 0.25, "biome.percentage_tundra": 0.25, "biome.percentage_artic": 0.25 } },
  { id: "wild", name: "No roads", about: "Rivers but no roads, for a wilder map.", params: { "road.enable_road": 0 } },
  { id: "dry", name: "No rivers", about: "Roads but no rivers.", params: { "river.enable_river": 0 } },
  { id: "lowtide", name: "Flooded coast", about: "Higher sea level: smaller island, more water.", oceanLevel: 120 },
];

export function presetGen(id: string): GenValues {
  const g = defaultGen();
  const p = MAP_PRESETS.find((x) => x.id === id);
  if (!p) return g;
  return { ...g, params: { ...g.params, ...(p.params ?? {}) }, oceanLevel: p.oceanLevel ?? 0 };
}

/** Sizes most console servers run. */
export const DISCOVER_SIZES = WORLD_SIZES.filter((s) => s >= 3000);

/** The Discover feed: one new map every minute, the same for everyone, no server needed. */
export const DISCOVER_EVERY_MS = 60_000;
export function discoverMap(minute: number) {
  const r = mulberry32((minute * 2654435761) >>> 0);
  r();
  return { minute, seed: 1 + Math.floor(r() * (SEED_MAX - 1)), size: DISCOVER_SIZES[Math.floor(r() * DISCOVER_SIZES.length)]! };
}
/** The latest maps, newest first, optionally only one world size. */
export function discoverFeed(now: number, count: number, size?: number) {
  const out: ReturnType<typeof discoverMap>[] = [];
  let m = Math.floor(now / DISCOVER_EVERY_MS);
  for (let tries = 0; out.length < count && tries < count * 20; tries++, m--) {
    const d = discoverMap(m);
    if (!size || d.size === size) out.push(d);
  }
  return out;
}

/** A shape as a square land/sea mask, row by row from the north. */
export type ShapeMask = { n: number; cells: Uint8Array };

/** The land/sea mask of a seed at low resolution, for the shape finder. */
export function seedMask(seed: number, size: number, n = 32, gen?: GenValues): ShapeMask {
  const m = generateMap({ seed, size, px: n, gen });
  const cells = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) cells[k] = m.height[k]! > 0 ? 1 : 0;
  return { n, cells };
}

/** How alike two masks are: shared land over all land (0..1). */
export function shapeScore(a: ShapeMask, b: ShapeMask): number {
  if (a.n !== b.n) return 0;
  let both = 0;
  let either = 0;
  for (let k = 0; k < a.cells.length; k++) {
    if (a.cells[k] && b.cells[k]) both++;
    if (a.cells[k] || b.cells[k]) either++;
  }
  return either ? both / either : 0;
}
