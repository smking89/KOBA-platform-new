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
export type RenderResult = {
  px: number;
  /** Height per pixel, -1 (deep sea) to 1 (peak), sea level at 0. */
  height: Float32Array;
  /** 0 desert, 1 temperate, 2 tundra, 3 snow. */
  biome: Uint8Array;
  landShare: number;
};

/** Generates the height and biome fields. px = image width in pixels (square). */
export function generateMap({ seed, size, px, gen = defaultGen() }: RenderInput): RenderResult {
  const P = (k: string) => gen.params[k] ?? GEN_PARAMS.find((x) => x.key === k)!.def;
  const N = (k: string) => gen.noise[k] ?? NOISE_PARAMS.find((x) => x.key === k)!.def;
  const nShape = makeNoise(seed);
  const nLand = makeNoise(seed ^ 0x9e3779b9);
  const nLake = makeNoise(seed ^ 0x85ebca6b);
  const nDetail = makeNoise(seed ^ 0xc2b2ae35);
  const nMount = makeNoise(seed ^ 0x27d4eb2f);
  const nBiome = makeNoise(seed ^ 0x165667b1);
  const height = new Float32Array(px * px);
  const biome = new Uint8Array(px * px);
  const half = size / 2;
  const centerBump = P("terrain.center_bump");
  const centerFall = Math.max(1, P("terrain.center_falloff"));
  const centerPad = P("terrain.center_padding");
  const borderFall = Math.max(1, P("terrain.border_falloff"));
  const borderPad = P("terrain.border_padding");
  const ocean0 = P("terrain.ocean_level0");
  const ocean1 = P("terrain.ocean_level1");
  const elevPlain = P("terrain.elevation_plain");
  const elevHill = P("terrain.elevation_hill");
  const elevMount = P("terrain.elevation_mountain");
  const fadeHill = Math.max(0.05, P("terrain.fade_hill"));
  const fadeMount = Math.max(0.05, P("terrain.fade_mountain"));
  const seaRaise = gen.oceanLevel > 500 ? Infinity : gen.oceanLevel / 500;
  const shares = [P("biome.percentage_arid"), P("biome.percentage_temperate"), P("biome.percentage_tundra"), P("biome.percentage_artic")];
  const total = shares.reduce((a, b) => a + b, 0) || 1;
  const cuts = shares.map((_, i) => shares.slice(0, i + 1).reduce((a, b) => a + b, 0) / total);
  const scale = 1 / 1000; // noise units per metre
  let land = 0;
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const wx = (i / (px - 1)) * size - half;
      const wz = half - (j / (px - 1)) * size;
      const x = wx * scale;
      const y = wz * scale;
      // Island mask: a rounded square, land in the middle and sea at the edge.
      const ax = Math.abs(wx) / half;
      const az = Math.abs(wz) / half;
      const round = Math.pow(ax ** 4 + az ** 4, 0.25); // 0 centre, 1 edge
      const edge = (1 - round - borderPad) * half;
      const border = smooth(Math.max(0, Math.min(1, edge / borderFall)));
      const r = Math.hypot(wx, wz) / half;
      const centre = centerBump * smooth(Math.max(0, Math.min(1, 1 - Math.max(0, r - centerPad) * (half / centerFall) * 0.6)));
      const warpX = nLand(x * 0.7 + 3.1, y * 0.7) * 0.35;
      const warpY = nLand(x * 0.7, y * 0.7 - 5.7) * 0.35;
      const shape = fbm(nShape, x + warpX, y + warpY, N("terrain.noise_base_shape"), 1.1) * 1.6;
      const landN = fbm(nLand, x, y, N("terrain.noise_base_land"), 0.6) * 0.12;
      const lake = fbm(nLake, x, y, N("terrain.noise_base_lake"), 1);
      let h = (shape + 0.42 * centre - 0.1 + landN) * border - (1 - border) * 0.5;
      if (lake < -0.14 && h > 0.2) h = Math.max(0.12, h - (-0.14 - lake) * 1.5);
      // Plains, hills and mountains on top of land.
      const lat = (y / (size * scale)) + 0.5; // 0 south, 1 north
      const band = lat < 0.33 ? "south" : lat < 0.66 ? "mid" : "north";
      const plain = fbm(nDetail, x, y, N(`terrain.noise_${band}_plain`), 4);
      const hill = fbm(nDetail, x + 40, y - 40, N(`terrain.noise_${band}_hill`), 3);
      const mount = fbm(nMount, x, y, N("terrain.noise_mountain"), 1.5);
      if (h > 0) {
        const inland = Math.min(1, h / 0.25);
        h += plain * elevPlain * 8 * inland;
        h += Math.max(0, hill) * elevHill * 6 * Math.pow(inland, 1 / fadeHill);
        h += Math.max(0, mount) * elevMount * 10 * Math.pow(inland, 1 / fadeMount);
      }
      // Sea level thresholds and owner sea rise.
      // A gentle shelf between the two ocean levels, no hard steps.
      if (h < ocean1 && h > ocean0) h = ocean0 + (h - ocean0) * 0.85;
      h -= seaRaise === Infinity ? 0 : seaRaise * 0.4;
      if (seaRaise === Infinity && h < 0.02) h = 0.02;
      h = Math.max(-1, Math.min(1, h));
      height[j * px + i] = h;
      if (h > 0) land++;
      const b = lat + fbm(nBiome, x, y, { oct: 3, freq: 1, amp: 0.08, offset: 0 }, 2);
      biome[j * px + i] = b < cuts[0]! ? 0 : b < cuts[1]! ? 1 : b < cuts[2]! ? 2 : 3;
    }
  }
  return { px, height, biome, landShare: land / (px * px) };
}

const BIOME_COLORS: [number, number, number][] = [
  [196, 172, 112], // desert
  [92, 128, 66], // temperate
  [116, 124, 86], // tundra
  [226, 232, 238], // snow
];

const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

/** Paints a style into RGBA pixels (px × px × 4). */
export function paintMap(r: RenderResult, style: MapStyle): Uint8ClampedArray {
  const { px, height, biome } = r;
  const out = new Uint8ClampedArray(px * px * 4);
  for (let k = 0; k < px * px; k++) {
    const h = height[k]!;
    // Light from the north-west for shading.
    const i = k % px;
    const j = (k / px) | 0;
    const hx = height[j * px + Math.min(px - 1, i + 1)]! - height[j * px + Math.max(0, i - 1)]!;
    const hy = height[Math.min(px - 1, j + 1) * px + i]! - height[Math.max(0, j - 1) * px + i]!;
    const shade = Math.max(0.65, Math.min(1.25, 1 - (hx - hy) * 6));
    let c: [number, number, number];
    if (style === "height") {
      const v = Math.round(((h + 1) / 2) * 255);
      c = [v, v, v];
    } else if (h <= 0) {
      const d = Math.min(1, -h / 0.5);
      c = style === "topo" ? [mix(170, 90, d), mix(205, 140, d), mix(230, 200, d)] : [mix(64, 22, d), mix(110, 52, d), mix(128, 82, d)];
    } else if (style === "biome") {
      c = BIOME_COLORS[biome[k]!]!;
    } else if (style === "topo") {
      const band = Math.floor(h * 20);
      const t = Math.min(1, h);
      const line = Math.floor(height[k]! * 20) !== Math.floor((height[Math.max(0, k - 1)] ?? 0) * 20) || Math.floor(h * 20) !== Math.floor((height[Math.max(0, k - px)] ?? 0) * 20);
      c = line ? [90, 70, 50] : [mix(200, 150, t), mix(220, 120, t), mix(160, 90, t)];
      void band;
    } else {
      const beach = h < 0.02;
      const base = beach ? [214, 198, 150] as [number, number, number] : BIOME_COLORS[biome[k]!]!;
      const rock = Math.min(1, Math.max(0, (h - 0.75) * 3));
      c = [mix(base[0], 128, rock), mix(base[1], 122, rock), mix(base[2], 116, rock)];
    }
    const s = style === "height" ? 1 : shade;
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
