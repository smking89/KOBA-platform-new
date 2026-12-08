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

export type RenderInput = { seed: number; size: number; px: number; gen?: GenValues };
export type Monument = { name: string; x: number; y: number };
export type RenderResult = {
  px: number;
  /** Height per pixel, -1 (deep sea) to 1 (peak), sea level at 0. */
  height: Float32Array;
  /** 0 desert, 1 temperate, 2 tundra, 3 snow. */
  biome: Uint8Array;
  /** 1 river, 2 road, per pixel. */
  lines: Uint8Array;
  /** Pixel positions of monument markers (picked by our generator, not the game's). */
  monuments: Monument[];
  landShare: number;
};

/** Monuments the map settings can spawn, biggest first. */
export const MONUMENT_NAMES = [
  "Launch Site", "Military Base", "Airfield", "Power Plant", "Train Yard", "Water Treatment", "Dome", "Satellite Dish",
  "Harbor", "Lighthouse", "Supermarket", "Gas Station", "Mining Outpost", "Oxum's Gas Station", "Sewer Branch", "Ranch",
];

/** Generates the height, biome, rivers, roads and monument spots. px = image width in pixels (square). */
export function generateMap({ seed, size, px, gen = defaultGen() }: RenderInput): RenderResult {
  const P = (k: string) => gen.params[k] ?? GEN_PARAMS.find((x) => x.key === k)!.def;
  const N = (k: string) => gen.noise[k] ?? NOISE_PARAMS.find((x) => x.key === k)!.def;
  const rand = mulberry32(seed ^ 0x5bd1e995);
  const nShape = makeNoise(seed);
  const nWarp = makeNoise(seed ^ 0x9e3779b9);
  const nLake = makeNoise(seed ^ 0x85ebca6b);
  const nDetail = makeNoise(seed ^ 0xc2b2ae35);
  const nMount = makeNoise(seed ^ 0x27d4eb2f);
  const nBiome = makeNoise(seed ^ 0x165667b1);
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

  // 1. Island shape: warped noise plus a pull towards the middle and a fade into sea at the edge.
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const u = (i / (px - 1)) * 2 - 1; // -1 west .. 1 east
      const v = 1 - (j / (px - 1)) * 2; // 1 north .. -1 south
      const x = u * km * 0.5;
      const y = v * km * 0.5;
      const wx = x + nWarp(x * 0.9 + 7.1, y * 0.9) * 0.45;
      const wy = y + nWarp(x * 0.9, y * 0.9 - 3.3) * 0.45;
      const shape = flat ? 0 : fbm(nShape, wx, wy, shapeN, 3.2) + nLake(x * 3 + 11, y * 3) * 0.12 + nLake(x * 8, y * 8 - 5) * 0.04;
      const r = Math.pow(Math.pow(Math.abs(u), 2.5) + Math.pow(Math.abs(v), 2.5), 1 / 2.5) + nWarp(x * 0.5 - 9, y * 0.5 + 4) * 0.18;
      const edgeM = (1 - r) * half - borderPad * half;
      const border = smooth(Math.max(0, Math.min(1, edgeM / borderFall)));
      const centre = centerBump * smooth(Math.max(0, Math.min(1, 1 - Math.max(0, Math.hypot(u, v) - centerPad) / 1.1)));
      raw[j * px + i] = shape * 2.2 + centre * 0.35 - (1 - border) * 1.6;
    }
  }
  // Coast where about half of the map is land, so every seed fills the square like RCE maps do.
  const sorted = Float32Array.from(raw).sort();
  const coast = sorted[Math.floor(n * 0.5)]!;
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
      h = h * 0.35 * inland + plain * elevPlain * 4 * inland + Math.max(0, hill) * elevHill * 3 * Math.pow(inland, 1 / fadeHill);
      h += Math.pow(Math.max(0, ridge), 3) * elevMount * 1.2 * Math.pow(inland, 1 / fadeMount);
      // Lakes, well inland only.
      const lake = fbm(nLake, x, y, N("terrain.noise_base_lake"), 1.2);
      if (lake < -0.24 && h > 0.18) h = Math.max(-0.02, h - (-0.24 - lake) * 3);
      h = Math.max(0.004, h);
      if (lake < -0.24 && h <= 0.005) h = -0.02;
    } else {
      h = Math.max(-1, h * 1.4);
    }
    height[k] = Math.min(1, h);
  }
  // Owner sea level: 1-500 floods low land, 501+ removes the ocean.
  if (gen.oceanLevel > 500) for (let k = 0; k < n; k++) height[k] = Math.max(0.004, height[k]! + 0.02);
  else if (gen.oceanLevel > 0) for (let k = 0; k < n; k++) height[k] = height[k]! - gen.oceanLevel / 2500;

  // 3. Biomes: desert in the south up to snow in the north, with wavy borders.
  const shares = [P("biome.percentage_arid"), P("biome.percentage_temperate"), P("biome.percentage_tundra"), P("biome.percentage_artic")];
  const total = shares.reduce((a, b) => a + b, 0) || 1;
  const cuts = shares.map((_, i) => shares.slice(0, i + 1).reduce((a, b) => a + b, 0) / total);
  const biome = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const i = k % px;
    const j = (k / px) | 0;
    const lat = 1 - j / (px - 1);
    const wob = nBiome((i / px) * km * 0.6, (j / px) * km * 0.6) * 0.13 + nBiome((i / px) * km * 2.5, (j / px) * km * 2.5) * 0.04;
    const b = lat + wob;
    biome[k] = b < cuts[0]! ? 0 : b < cuts[1]! ? 1 : b < cuts[2]! ? 2 : 3;
  }

  // 4. Distance from the sea, for roads and monument spots.
  const dist = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let qh = 0;
  let qt = 0;
  for (let k = 0; k < n; k++) if (height[k]! <= 0) {
    dist[k] = 0;
    queue[qt++] = k;
  }
  while (qh < qt) {
    const k = queue[qh++]!;
    const i = k % px;
    const nb = [i > 0 ? k - 1 : -1, i < px - 1 ? k + 1 : -1, k - px, k + px];
    for (const m of nb) if (m >= 0 && m < n && dist[m] === -1) {
      dist[m] = dist[k]! + 1;
      queue[qt++] = m;
    }
  }
  const metresPerPx = size / px;
  // Sea depth grows smoothly with distance from land, like the in-game map's shelf.
  {
    const sea = new Int32Array(n).fill(-1);
    let h0 = 0;
    let t0 = 0;
    for (let k = 0; k < n; k++) if (height[k]! > 0) {
      sea[k] = 0;
      queue[t0++] = k;
    }
    while (h0 < t0) {
      const k = queue[h0++]!;
      const i = k % px;
      for (const m of [i > 0 ? k - 1 : -1, i < px - 1 ? k + 1 : -1, k - px, k + px]) if (m >= 0 && m < n && sea[m] === -1) {
        sea[m] = sea[k]! + 1;
        queue[t0++] = m;
      }
    }
    for (let k = 0; k < n; k++) if (height[k]! <= 0) height[k] = -Math.min(1, 0.01 + (sea[k]! * metresPerPx) / 700);
  }
  const lines = new Uint8Array(n);
  const mark = (i: number, j: number, v: number, w = 1) => {
    for (let dy = -w + 1; dy < w; dy++) for (let dx = -w + 1; dx < w; dx++) {
      const ii = i + dx;
      const jj = j + dy;
      if (ii >= 0 && jj >= 0 && ii < px && jj < px && height[jj * px + ii]! > 0) lines[jj * px + ii] = Math.max(lines[jj * px + ii]!, v);
    }
  };

  // 5. Rivers: from high ground downhill to the sea.
  if (P("river.enable_river") >= 1) {
    const sources = Math.round(km * 2.2);
    for (let r = 0, tries = 0; r < sources && tries < 400; tries++) {
      const k = Math.floor(rand() * n);
      if (height[k]! < 0.25 || dist[k]! * metresPerPx < 300) continue;
      r++;
      let i = k % px;
      let j = (k / px) | 0;
      for (let step = 0; step < px * 2; step++) {
        mark(i, j, 1, px > 400 ? 2 : 1);
        if (height[j * px + i]! <= 0) break;
        let best = -1;
        let bestH = Infinity;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
          const ii = i + dx;
          const jj = j + dy;
          if (ii < 0 || jj < 0 || ii >= px || jj >= px) continue;
          // Prefer downhill and towards the sea, with a little wander.
          const score = height[jj * px + ii]! + dist[jj * px + ii]! * 0.004 + rand() * 0.01;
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

  // 6. Monument spots: flat land away from the coast, spread out.
  const monuments: Monument[] = [];
  const want = Math.min(MONUMENT_NAMES.length, Math.round(km * 3.2));
  const minGap = px * 0.13;
  for (let tries = 0; monuments.length < want && tries < 4000; tries++) {
    const i = Math.floor(rand() * px);
    const j = Math.floor(rand() * px);
    const k = j * px + i;
    const coastal = MONUMENT_NAMES[monuments.length]!.match(/Harbor|Lighthouse/);
    const d = dist[k]! * metresPerPx;
    if (height[k]! <= 0 || (coastal ? d > 120 || d < 20 : d < 250)) continue;
    if (monuments.some((m) => Math.hypot(m.x - i, m.y - j) < minGap)) continue;
    monuments.push({ name: MONUMENT_NAMES[monuments.length]!, x: i, y: j });
  }

  // 7. Roads: a ring road inland from the coast, and links from it to the monuments.
  if (P("road.enable_road") >= 1) {
    const ringPx = Math.max(3, Math.round(180 / metresPerPx));
    for (let k = 0; k < n; k++) if (dist[k] === ringPx) mark(k % px, (k / px) | 0, 2, px > 400 ? 2 : 1);
    for (const m of monuments) {
      let i = m.x;
      let j = m.y;
      for (let step = 0; step < px && dist[j * px + i]! > ringPx; step++) {
        mark(i, j, 2, px > 400 ? 2 : 1);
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

  let land = 0;
  for (let k = 0; k < n; k++) if (height[k]! > 0) land++;
  return { px, height, biome, lines, monuments, landShare: land / n };
}

// Colours chosen to read like the in-game map: muted, slightly painterly.
const BIOME_COLORS: [number, number, number][] = [
  [196, 170, 118], // desert sand
  [104, 118, 72], // temperate grass
  [122, 120, 86], // tundra
  [224, 228, 228], // snow
];
const OCEAN_DEEP: [number, number, number] = [36, 66, 82];
const OCEAN_SHALLOW: [number, number, number] = [74, 116, 122];
const BEACH: [number, number, number] = [200, 184, 140];
const RIVER: [number, number, number] = [70, 112, 120];
const ROAD: [number, number, number] = [178, 160, 120];

const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
const mix3 = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Paints a style into RGBA pixels (px × px × 4). */
export function paintMap(r: RenderResult, style: MapStyle): Uint8ClampedArray {
  const { px, height, biome, lines } = r;
  const out = new Uint8ClampedArray(px * px * 4);
  const at = (i: number, j: number) => height[Math.min(px - 1, Math.max(0, j)) * px + Math.min(px - 1, Math.max(0, i))]!;
  for (let k = 0; k < px * px; k++) {
    const h = height[k]!;
    const i = k % px;
    const j = (k / px) | 0;
    const hx = at(i + 1, j) - at(i - 1, j);
    const hy = at(i, j + 1) - at(i, j - 1);
    const shade = Math.max(0.78, Math.min(1.18, 1 - (hx - hy) * 9));
    let c: [number, number, number];
    if (style === "height") {
      const v = Math.round(((h + 1) / 2) * 255);
      c = [v, v, v];
    } else if (h <= 0) {
      const d = Math.min(1, -h / 0.35);
      c = style === "topo" ? mix3([176, 206, 226], [96, 140, 190], d) : mix3(OCEAN_SHALLOW, OCEAN_DEEP, Math.sqrt(d));
      // Darker line along the coast, like the in-game map.
      if (style !== "topo" && h > -0.015) c = mix3(c, [52, 70, 70], 0.5);
    } else if (style === "biome") {
      c = BIOME_COLORS[biome[k]!]!;
    } else if (style === "topo") {
      const level = (x: number) => Math.floor(x * 25);
      const line = level(h) !== level(at(i - 1, j)) || level(h) !== level(at(i, j - 1));
      c = line ? [120, 96, 70] : mix3([210, 222, 170], [170, 130, 90], Math.min(1, h * 1.5));
    } else {
      const sand = h < 0.012 && biome[k]! !== 3;
      c = sand ? BEACH : BIOME_COLORS[biome[k]!]!;
      // Steep slopes and high ground turn to rock.
      const slope = Math.hypot(hx, hy) * px * 0.06;
      const rock = Math.min(1, Math.max(0, slope - 0.35) * 1.5 + Math.max(0, h - 0.7) * 2);
      if (biome[k]! !== 3) c = mix3(c, [118, 112, 100], rock);
      // Gentle texture so large areas aren't flat colour.
      const t = ((i * 73856093) ^ (j * 19349663)) & 7;
      c = mix3(c, [0, 0, 0], t * 0.006);
    }
    if (style === "ingame" || style === "biome") {
      if (lines[k] === 1) c = RIVER;
      else if (lines[k] === 2) c = ROAD;
    }
    const s = style === "height" || h <= 0 ? 1 : shade;
    out[k * 4] = Math.min(255, c[0] * s);
    out[k * 4 + 1] = Math.min(255, c[1] * s);
    out[k * 4 + 2] = Math.min(255, c[2] * s);
    out[k * 4 + 3] = 255;
  }
  return out;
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
