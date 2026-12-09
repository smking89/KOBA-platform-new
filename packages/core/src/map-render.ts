/**
 * KOBA's own map renderer: an original terrain generator written from scratch. It is driven by
 * the seed, the world size and the world generation settings from tools.ts, so owners can see
 * what each setting does. It is NOT the game's generator and does not try to copy it: a seed
 * here does not make the same island as in game. Browser-safe, no dependencies.
 */
import { GEN_PARAMS, NOISE_PARAMS, defaultGen, type GenValues, type NoiseValue } from "./tools";

export type MapStyle = "ingame" | "height" | "biome" | "topo";
export const MAP_STYLES: { id: MapStyle; label: string }[] = [
  { id: "ingame", label: "Map" },
  { id: "height", label: "Height" },
  { id: "biome", label: "Biomes" },
  { id: "topo", label: "Topo" },
];

/** Rust's map grid squares are about 146.3 m (same as GRID_METERS in maps.ts, kept here so this file stays dependency-free). */
const GRID_METRES = 146.3;

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded 2D gradient noise, roughly -1..1. */
export function makeNoise(seed: number) {
  const rand = mulberry32(seed);
  const perm = new Uint16Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]!;
  const gx = new Float32Array(256);
  const gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const a = rand() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const g = (ix: number, iy: number, dx: number, dy: number) => {
      const h = perm[perm[ix]! + iy]!;
      return gx[h]! * dx + gy[h]! * dy;
    };
    const u = fade(xf);
    const v = fade(yf);
    const a = g(X, Y, xf, yf) + u * (g(X + 1, Y, xf - 1, yf) - g(X, Y, xf, yf));
    const b = g(X, Y + 1, xf, yf - 1) + u * (g(X + 1, Y + 1, xf - 1, yf - 1) - g(X, Y + 1, xf, yf - 1));
    return (a + v * (b - a)) * 1.414;
  };
}

function fbm(noise: (x: number, y: number) => number, x: number, y: number, n: NoiseValue, base: number) {
  const oct = Math.max(1, Math.min(12, Math.round(n.oct)));
  if (n.amp === 0 || n.freq === 0) return n.offset;
  let sum = 0;
  let amp = 1;
  let f = n.freq * base;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise(x * f + i * 17.3, y * f - i * 9.1);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return (sum / norm) * n.amp + n.offset;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

export type RenderInput = {
  seed: number;
  size: number;
  px: number;
  gen?: GenValues;
  /** Monuments to mark, by their host panel names (G-Portal's list). Leave out for a typical set for the size. */
  wanted?: string[];
};
/** land = inland monument, coast = on the shore, cave = in the hills, offshore = out at sea. */
export type MonumentKind = "land" | "coast" | "cave" | "offshore";
export type Monument = { name: string; x: number; y: number; kind?: MonumentKind };
export type RenderResult = {
  px: number;
  /** Height per pixel, -1 (deep sea) to 1 (peak), sea level at 0. */
  height: Float32Array;
  /** 0 desert, 1 temperate, 2 tundra, 3 snow. */
  biome: Uint8Array;
  /** 1 river, 2 road, 3 monument ground, 4 offshore platform, per pixel. */
  lines: Uint8Array;
  /** Fine ground texture, about -1..1, for painting. */
  tex: Float32Array;
  /** Pixel positions of monument markers (picked by our generator, not the game's). */
  monuments: Monument[];
  landShare: number;
};

/** A typical monument set, biggest first, used when no list is given. Bigger maps take more of it. */
export const MONUMENT_NAMES = [
  "Launch Site", "Airfield", "Military Tunnel", "Power Plant", "Train Yard", "Water Treatment Plant", "Dome", "Satellite Dish",
  "Large Harbour", "Outpost", "Bandit Camp", "Lighthouse", "Abandoned Supermarket", "Oxum's Gas Station", "Mining Outpost", "Sewer",
  "Small Harbour", "Fishing Village B", "Ranch", "Stone Quarry", "Sulfur Quarry", "HQM Quarry",
];
const DEFAULT_OFFSHORE = ["Large Oil Rig", "Oil Rig"];
const DEFAULT_CAVES = ["Cave Large Hard", "Cave Medium Medium", "Cave Small Easy", "Cave Small Medium"];
/** Listed by hosts but never spawns (RCE docs), so it is never marked. */
const NOT_MARKED = /^Junkyard$/;

export function monumentKind(name: string): MonumentKind {
  if (/Oil Rig|Underwater Lab|Cargo Ship/.test(name)) return "offshore";
  if (/^Cave /.test(name)) return "cave";
  if (/Harbou?r|Lighthouse|Fishing Village/.test(name)) return "coast";
  return "land";
}
/** Ground size of a monument in metres (for spacing and the flattened ground drawn under it). */
function footprint(name: string): number {
  if (/Launch Site|Airfield|Train Yard|Military Base|Arctic Research|Large Harbour|Water Treatment|Power Plant|Military Tunnel/.test(name)) return 220;
  if (/Dome|Satellite|Outpost|Bandit|Radtown|Small Harbour|Large Oil Rig/.test(name)) return 140;
  if (/Lake|Well|Canyon|Oasis|Bunker|Cave/.test(name)) return 50;
  return 90;
}

/** Generates the height, biome, rivers, roads and monument spots. px = image width in pixels (square). */
export function generateMap({ seed, size, px, gen = defaultGen(), wanted }: RenderInput): RenderResult {
  const P = (k: string) => gen.params[k] ?? GEN_PARAMS.find((x) => x.key === k)!.def;
  const N = (k: string) => gen.noise[k] ?? NOISE_PARAMS.find((x) => x.key === k)!.def;
  const rand = mulberry32(seed ^ 0x5bd1e995);
  const nShape = makeNoise(seed);
  const nWarp = makeNoise(seed ^ 0x9e3779b9);
  const nLake = makeNoise(seed ^ 0x85ebca6b);
  const nDetail = makeNoise(seed ^ 0xc2b2ae35);
  const nMount = makeNoise(seed ^ 0x27d4eb2f);
  const nBiome = makeNoise(seed ^ 0x165667b1);
  const nDry = makeNoise(seed ^ 0x3c6ef372);
  const nIsle = makeNoise(seed ^ 0x7f4a7c15);
  const nTex = makeNoise(seed ^ 0x2545f491);
  const n = px * px;
  const raw = new Float32Array(n);
  const half = size / 2;
  const km = size / 1000;
  const centerBump = P("terrain.center_bump");
  const centerPad = P("terrain.center_padding");
  const borderFall = Math.max(1, P("terrain.border_falloff"));
  const borderPad = P("terrain.border_padding");
  const shapeN = N("terrain.noise_base_shape");
  const flat = shapeN.amp === 0 || shapeN.freq === 0;

  // 1. Island shape: a square that fills most of the frame (like RCE maps), with a ragged coast of bays, points and
  // small islands. Edge noise is in map units, not metres, so every size gets the same look.
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const u = (i / (px - 1)) * 2 - 1; // -1 west .. 1 east
      const v = 1 - (j / (px - 1)) * 2; // 1 north .. -1 south
      const x = u * km * 0.5;
      const y = v * km * 0.5;
      const qx = x + nWarp(x * 0.7 + 7.1, y * 0.7) * 0.45;
      const qy = y + nWarp(x * 0.7, y * 0.7 - 3.3) * 0.45;
      const shape = flat ? 0 : fbm(nShape, qx, qy, shapeN, 3.2) + nLake(x * 3 + 11, y * 3) * 0.1;
      const edgeNoise =
        nWarp(u * 2.2 - 9, v * 2.2 + 4) * 0.09 + nWarp(u * 5.5 + 2, v * 5.5 - 6) * 0.06 + nWarp(u * 13 - 13, v * 13 + 9) * 0.035 + nWarp(u * 30 + 3, v * 30) * 0.015;
      const r = Math.pow(Math.pow(Math.abs(u), 9) + Math.pow(Math.abs(v), 9), 1 / 9) / 0.86 + edgeNoise;
      const edgeM = (1 - r) * half - borderPad * half;
      const border = smooth(Math.max(0, Math.min(1, edgeM / borderFall)));
      const centre = centerBump * smooth(Math.max(0, Math.min(1, 1 - Math.max(0, Math.hypot(u, v) - centerPad) / 1.1)));
      // Small islands just off the coast.
      const isle = Math.max(0, nIsle(u * 9 + 3, v * 9 - 1) - 0.3) * 5 * (1 - border) * (r < 1.1 && Math.max(Math.abs(u), Math.abs(v)) < 0.93 ? 1 : 0);
      // Always open sea along the outer edge of the square, like in game.
      const rim = Math.max(0, Math.max(Math.abs(u), Math.abs(v)) - 0.95) / 0.05;
      raw[j * px + i] = shape * 0.9 + centre * 0.25 - (1 - border) * 2.4 + isle - rim * rim * 4;
    }
  }
  // Coast where about 70% of the map is land.
  const sorted = Float32Array.from(raw).sort();
  const coast = sorted[Math.floor(n * 0.3)]!;
  const spread = Math.max(0.05, sorted[n - 1]! - coast);

  // 2. Height on land: rises inland, with hills and (when set) mountains.
  const height = new Float32Array(n);
  const elevPlain = P("terrain.elevation_plain");
  const elevHill = P("terrain.elevation_hill");
  const elevMount = P("terrain.elevation_mountain");
  const fadeHill = Math.max(0.05, P("terrain.fade_hill"));
  const fadeMount = Math.max(0.05, P("terrain.fade_mountain"));
  const beach = Math.max(0.002, P("terrain.beach_slope"));
  for (let k = 0; k < n; k++) {
    const i = k % px;
    const j = (k / px) | 0;
    const x = (i / px) * km;
    const y = (j / px) * km;
    let h = (raw[k]! - coast) / spread; // 0 at the coast, about 1 at the highest point
    if (h > 0) {
      const lat = 1 - j / (px - 1);
      const band = lat < 0.33 ? "south" : lat < 0.66 ? "mid" : "north";
      const inland = Math.min(1, h / (0.08 + beach * 20));
      const plain = fbm(nDetail, x, y, N(`terrain.noise_${band}_plain`), 6);
      const hill = fbm(nDetail, x + 40, y - 40, N(`terrain.noise_${band}_hill`), 4);
      const ridge = 1 - Math.abs(fbm(nMount, x, y, N("terrain.noise_mountain"), 2.2) / Math.max(0.001, N("terrain.noise_mountain").amp));
      // How much land rises inland follows the hill and mountain heights, so "flat" presets really look flat.
      const rise = Math.min(2, Math.max(0.25, (elevHill + elevMount) / 0.5));
      h = h * 0.35 * rise * inland + plain * elevPlain * 4 * inland + Math.max(0, hill) * elevHill * 3 * Math.pow(inland, 1 / fadeHill);
      h += Math.pow(Math.max(0, ridge), 3) * elevMount * 1.2 * Math.pow(inland, 1 / fadeMount);
      // Lakes, well inland only.
      const lake = fbm(nLake, x, y, N("terrain.noise_base_lake"), 1.2);
      if (lake < -0.26 && h > 0.18) h = Math.max(-0.02, h - (-0.26 - lake) * 3);
      h = Math.max(0.004, h);
      if (lake < -0.26 && h <= 0.005) h = -0.02;
    } else {
      h = Math.max(-1, h * 1.4);
    }
    height[k] = Math.min(1, h);
  }
  // Owner sea level: 1-500 floods low land, 501+ removes the ocean.
  if (gen.oceanLevel > 500) for (let k = 0; k < n; k++) height[k] = Math.max(0.004, height[k]! + 0.02);
  else if (gen.oceanLevel > 0) for (let k = 0; k < n; k++) height[k] = height[k]! - gen.oceanLevel / 2500;

  // 3. Biomes as patches spread over the whole map, like RCE maps: big snow fields with tundra around them, and
  // desert patches among the forest. The shares follow the biome settings.
  const shares = [P("biome.percentage_arid"), P("biome.percentage_temperate"), P("biome.percentage_tundra"), P("biome.percentage_artic")].map((s) => Math.max(0, s));
  const total = shares.reduce((a, b) => a + b, 0) || 1;
  const [sArid, , sTundra, sSnow] = shares.map((s) => s / total) as [number, number, number, number];
  const cold = new Float32Array(n);
  const dry = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const u = ((k % px) / px) * 2 - 1;
    const v = (((k / px) | 0) / px) * 2 - 1;
    cold[k] = nBiome(u * 1.5 + 3.3, v * 1.5 - 1.1) + nBiome(u * 4 + 7, v * 4) * 0.28 + nBiome(u * 11, v * 11 - 3) * 0.12 + nBiome(u * 26 + 1, v * 26) * 0.05;
    dry[k] = nDry(u * 3.2, v * 3.2) + nDry(u * 8 - 4, v * 8 + 2) * 0.35 + nDry(u * 22, v * 22) * 0.12;
  }
  const quantile = (vals: number[], q: number) => {
    if (!vals.length) return 0;
    vals.sort((a, b) => a - b);
    return vals[Math.min(vals.length - 1, Math.max(0, Math.floor(vals.length * q)))]!;
  };
  const landIdx: number[] = [];
  for (let k = 0; k < n; k++) if (height[k]! > 0) landIdx.push(k);
  const snowCut = sSnow > 0 ? quantile(landIdx.map((k) => cold[k]!), 1 - sSnow) : Infinity;
  const tundraCut = sSnow + sTundra > 0 ? quantile(landIdx.map((k) => cold[k]!), 1 - sSnow - sTundra) : Infinity;
  const warmLeft = 1 - sSnow - sTundra;
  const aridCut = sArid > 0 && warmLeft > 0 ? quantile(landIdx.filter((k) => cold[k]! < tundraCut).map((k) => dry[k]!), 1 - Math.min(1, sArid / warmLeft)) : Infinity;
  const biome = new Uint8Array(n);
  for (let k = 0; k < n; k++) biome[k] = cold[k]! >= snowCut ? 3 : cold[k]! >= tundraCut ? 2 : dry[k]! >= aridCut ? 0 : 1;

  // 4. Distance from the sea (on land) and from land (at sea), for roads, depth and monument spots.
  const bfs = (isStart: (k: number) => boolean) => {
    const d = new Int32Array(n).fill(-1);
    const queue = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let k = 0; k < n; k++) if (isStart(k)) {
      d[k] = 0;
      queue[qt++] = k;
    }
    while (qh < qt) {
      const k = queue[qh++]!;
      const i = k % px;
      for (const m of [i > 0 ? k - 1 : -1, i < px - 1 ? k + 1 : -1, k - px, k + px]) if (m >= 0 && m < n && d[m] === -1) {
        d[m] = d[k]! + 1;
        queue[qt++] = m;
      }
    }
    return d;
  };
  const dist = bfs((k) => height[k]! <= 0);
  const sea = bfs((k) => height[k]! > 0);
  const metresPerPx = size / px;
  // Sea depth grows smoothly with distance from land, like the in-game map's shelf.
  for (let k = 0; k < n; k++) if (height[k]! <= 0) height[k] = -Math.min(1, 0.01 + (Math.max(0, sea[k]!) * metresPerPx) / 700);
  const lines = new Uint8Array(n);
  const mark = (i: number, j: number, v: number, w = 1) => {
    for (let dy = -w + 1; dy < w; dy++) for (let dx = -w + 1; dx < w; dx++) {
      const ii = i + dx;
      const jj = j + dy;
      if (ii >= 0 && jj >= 0 && ii < px && jj < px && height[jj * px + ii]! > 0 && lines[jj * px + ii]! < 3) lines[jj * px + ii] = Math.max(lines[jj * px + ii]!, v);
    }
  };

  // 5. Rivers: from high ground downhill to the sea.
  if (P("river.enable_river") >= 1) {
    const sources = Math.round(km * 1.6);
    for (let r = 0, tries = 0; r < sources && tries < 400; tries++) {
      const k = Math.floor(rand() * n);
      if (height[k]! < 0.25 || dist[k]! * metresPerPx < 400) continue;
      r++;
      let i = k % px;
      let j = (k / px) | 0;
      for (let step = 0; step < px * 2; step++) {
        mark(i, j, 1, px >= 400 ? 2 : 1);
        if (height[j * px + i]! <= 0) break;
        let best = -1;
        let bestH = Infinity;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
          const ii = i + dx;
          const jj = j + dy;
          if (ii < 0 || jj < 0 || ii >= px || jj >= px) continue;
          // Prefer downhill and towards the sea, with a little wander.
          const score = height[jj * px + ii]! + dist[jj * px + ii]! * 0.003 + nWarp((ii / px) * 14 + r * 3.1, (jj / px) * 14) * 0.035 + rand() * 0.012;
          if (score < bestH) {
            bestH = score;
            best = jj * px + ii;
          }
        }
        if (best < 0) break;
        i = best % px;
        j = (best / px) | 0;
      }
    }
  }

  // 6. Monument spots for the monuments asked for: inland ones on flat ground, harbours and lighthouses on the
  // shore, caves in the hills, oil rigs, labs and cargo ships out at sea. Spread out, biggest first.
  const list = (wanted ?? [
    ...MONUMENT_NAMES.slice(0, Math.max(3, Math.round(km * 4.2))),
    ...(km >= 2 ? DEFAULT_OFFSHORE : []),
    ...DEFAULT_CAVES.slice(0, Math.max(1, Math.round(km))),
  ])
    // Repeats are kept: a synced server can have three gas stations.
    .filter((name) => !NOT_MARKED.test(name))
    .sort((a, b) => footprint(b) - footprint(a));
  const monuments: Monument[] = [];
  let gap = Math.min(px * 0.14, (px * 0.62) / Math.sqrt(list.length + 1));
  for (const name of list) {
    const kind = monumentKind(name);
    const foot = footprint(name) / metresPerPx;
    let placed = false;
    for (let tries = 0; !placed && tries < 1500; tries++) {
      // Each failed round of tries lets monuments sit a little closer together.
      const g = tries < 500 ? gap : tries < 1000 ? gap * 0.7 : gap * 0.45;
      const i = Math.floor(rand() * px);
      const j = Math.floor(rand() * px);
      const k = j * px + i;
      const edge = Math.min(i, j, px - 1 - i, px - 1 - j) * metresPerPx;
      if (edge < (kind === "offshore" ? 160 : 120)) continue;
      if (kind === "offshore") {
        const off = sea[k]! * metresPerPx;
        if (height[k]! > 0) continue;
        const [lo, hi] = /Underwater Lab/.test(name) ? [70, 400] : /Cargo/.test(name) ? [250, 1200] : [140, 900];
        if (off < lo || off > hi) continue;
      } else {
        const d = dist[k]! * metresPerPx;
        if (height[k]! <= 0 || lines[k] === 1) continue;
        if (kind === "coast" && (d > 90 || d < 15)) continue;
        if (kind === "cave" && (d < 200 || height[k]! < 0.22)) continue;
        if (kind === "land" && d < Math.max(150, foot * metresPerPx * 0.8)) continue;
      }
      if (monuments.some((m) => Math.hypot(m.x - i, m.y - j) < g)) continue;
      monuments.push({ name, x: i, y: j, kind });
      placed = true;
      // Flattened ground (or a platform at sea) under the monument.
      const w = Math.max(1, Math.round(foot * 0.3));
      if (kind !== "cave") for (let dy = -w; dy <= w; dy++) for (let dx = -w; dx <= w; dx++) {
        const ii = i + dx;
        const jj = j + dy;
        if (ii < 0 || jj < 0 || ii >= px || jj >= px) continue;
        const kk = jj * px + ii;
        if (kind === "offshore") lines[kk] = 4;
        else if (height[kk]! > 0) lines[kk] = 3;
      }
    }
    if (monuments.length === list.length) break;
    gap = Math.max(px * 0.04, gap);
  }

  // 7. Roads: a ring road inland from the coast, and links from it to the inland monuments.
  if (P("road.enable_road") >= 1) {
    const ringPx = Math.max(3, Math.round(220 / metresPerPx));
    for (let k = 0; k < n; k++) if (dist[k] === ringPx) mark(k % px, (k / px) | 0, 2, 1);
    for (const m of monuments) {
      if (m.kind === "offshore" || m.kind === "cave") continue;
      let i = m.x;
      let j = m.y;
      for (let step = 0; step < px && dist[j * px + i]! > ringPx; step++) {
        mark(i, j, 2, 1);
        let best = -1;
        let bestD = Infinity;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
          const ii = i + dx;
          const jj = j + dy;
          if (ii < 0 || jj < 0 || ii >= px || jj >= px) continue;
          const dd = dist[jj * px + ii]! + rand() * 0.9;
          if (dd >= 0 && dd < bestD) {
            bestD = dd;
            best = jj * px + ii;
          }
        }
        if (best < 0) break;
        i = best % px;
        j = (best / px) | 0;
      }
    }
  }

  // Ground texture: fine speckle at a few scales (trees in forest, scrub in desert, drifts in snow).
  const tex = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    if (height[k]! <= 0) continue;
    const x = ((k % px) * metresPerPx) / 1000;
    const y = (((k / px) | 0) * metresPerPx) / 1000;
    tex[k] = nTex(x * 12, y * 12) * 0.35 + nTex(x * 40 + 5, y * 40) * 0.35 + nTex(x * 110 - 7, y * 110) * 0.3;
  }

  let land = 0;
  for (let k = 0; k < n; k++) if (height[k]! > 0) land++;
  return { px, height, biome, lines, tex, monuments, landShare: land / n };
}

// Colours chosen to read like the in-game map: dark teal sea, olive forest, speckled sand, icy snow.
const BIOME_COLORS: [number, number, number][] = [
  [176, 160, 116], // desert sand
  [76, 78, 40], // temperate forest
  [86, 84, 50], // tundra
  [190, 208, 216], // snow
];
const OCEAN_DEEP: [number, number, number] = [38, 62, 74];
const OCEAN_MID: [number, number, number] = [52, 84, 96];
const OCEAN_SHALLOW: [number, number, number] = [96, 134, 140];
const BEACH: [number, number, number] = [184, 170, 128];
const COASTLINE: [number, number, number] = [70, 66, 48];
const RIVER: [number, number, number] = [44, 80, 96];
const ROAD: [number, number, number] = [150, 136, 104];
const ROCK: [number, number, number] = [110, 104, 90];
const PAD: [number, number, number] = [118, 82, 62];
const RIG: [number, number, number] = [120, 126, 130];

const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
const mix3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Paints a style into RGBA pixels (px × px × 4). */
export function paintMap(r: RenderResult, style: MapStyle): Uint8ClampedArray {
  const { px, height, biome, lines, tex } = r;
  const out = new Uint8ClampedArray(px * px * 4);
  const at = (i: number, j: number) => height[Math.min(px - 1, Math.max(0, j)) * px + Math.min(px - 1, Math.max(0, i))]!;
  const relief = px / 512;
  for (let k = 0; k < px * px; k++) {
    const h = height[k]!;
    const i = k % px;
    const j = (k / px) | 0;
    const hx = at(i + 1, j) - at(i - 1, j);
    const hy = at(i, j + 1) - at(i, j - 1);
    // Soft light from the north-west: the in-game map is fairly flat.
    const shade = Math.max(0.78, Math.min(1.15, 1 - (hx - hy) * 7 * relief));
    let c: [number, number, number];
    if (style === "height") {
      const v = Math.round(((h + 1) / 2) * 255);
      c = [v, v, v];
    } else if (h <= 0) {
      const d = Math.min(1, -h / 0.3);
      if (style === "topo") c = mix3([176, 206, 226], [96, 140, 190], d);
      else c = d < 0.25 ? mix3(OCEAN_SHALLOW, OCEAN_MID, Math.sqrt(d / 0.25)) : mix3(OCEAN_MID, OCEAN_DEEP, Math.min(1, (d - 0.25) / 0.35));
      if (style === "ingame" && lines[k] === 4) c = RIG;
    } else if (style === "biome") {
      c = BIOME_COLORS[biome[k]!]!;
    } else if (style === "topo") {
      const level = (x: number) => Math.floor(x * 25);
      const line = level(h) !== level(at(i - 1, j)) || level(h) !== level(at(i, j - 1));
      c = line ? [120, 96, 70] : mix3([210, 222, 170], [170, 130, 90], Math.min(1, h * 1.5));
    } else {
      const b = biome[k]!;
      const t = tex[k]!;
      const sand = h < 0.012 && b !== 3;
      c = sand ? BEACH : BIOME_COLORS[b]!;
      if (b === 3) c = mix3(c, t > 0 ? [214, 226, 232] : [150, 170, 180], Math.abs(t) * 0.55); // drifts and icy streaks
      else if (b === 0) c = t > 0.12 ? mix3(c, [84, 82, 46], Math.min(0.85, 0.45 + t)) : mix3(c, [196, 182, 140], Math.max(0, -t) * 0.5); // scrub and trees dotted over the sand
      else if (b === 2) c = mix3(c, t > 0 ? [128, 124, 96] : [72, 74, 44], Math.abs(t) * 0.7);
      else c = mix3(c, t > 0 ? [98, 98, 52] : [54, 58, 30], Math.abs(t) * 0.8); // tree cover
      // Steep slopes and high ground turn to rock (snow stays pale).
      const slope = Math.hypot(hx, hy) * px * 0.06;
      const rock = Math.min(1, Math.max(0, slope - 0.4) * 1.2 + Math.max(0, h - 0.7) * 2);
      c = b === 3 ? mix3(c, [150, 162, 170], rock * 0.6) : mix3(c, ROCK, rock * 0.7);
      // Thin dark line right on the coast.
      if (h < 0.006) c = mix3(c, COASTLINE, 0.5);
    }
    if (style === "ingame" || style === "biome") {
      if (lines[k] === 1) c = RIVER;
      else if (lines[k] === 2) c = mix3(c, ROAD, 0.6);
      else if (lines[k] === 3 && style === "ingame") c = mix3(PAD, c, Math.max(0, tex[k]!) * 0.3);
    }
    const s = style === "height" || h <= 0 ? 1 : shade;
    out[k * 4] = Math.min(255, c[0] * s);
    out[k * 4 + 1] = Math.min(255, c[1] * s);
    out[k * 4 + 2] = Math.min(255, c[2] * s);
    out[k * 4 + 3] = 255;
  }
  return out;
}

/**
 * Where the KOBA watermark goes: the corner with the least land under it, as a box in pixels.
 * The mark is drawn see-through, so the map always shows through it.
 */
export function watermarkSpot(r: Pick<RenderResult, "px" | "height">, w: number, h: number, margin = Math.round(r.px * 0.015)) {
  const { px, height } = r;
  const corners = [
    { x: px - w - margin, y: px - h - margin },
    { x: margin, y: px - h - margin },
    { x: px - w - margin, y: margin },
    { x: margin, y: margin },
  ];
  let best = corners[0]!;
  let bestLand = Infinity;
  for (const c of corners) {
    let land = 0;
    for (let j = c.y; j < c.y + h; j++) for (let i = c.x; i < c.x + w; i++) if (height[j * px + i]! > 0) land++;
    if (land < bestLand) {
      bestLand = land;
      best = c;
    }
    if (land === 0) break;
  }
  return { ...best, w, h, overLand: bestLand > 0 };
}

/** Number of grid squares across a map of this size. */
export function gridCells(size: number): number {
  return Math.floor(size / GRID_METRES);
}

/** Grid column label: A..Z, AA, AB... (browser-safe copy of maps.ts gridColumn). */
export function gridLabel(n: number): string {
  let s = "";
  let x = n;
  do {
    s = String.fromCharCode(65 + (x % 26)) + s;
    x = Math.floor(x / 26) - 1;
  } while (x >= 0);
  return s;
}
