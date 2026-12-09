import type { Vec3 } from "./emotes";

/**
 * Shapes built from resource nodes (and other spawnable things): pyramids, bridges, houses, an arena and
 * text signs. Pure maths, no database: each returns the spots to spawn at, around an origin (usually where
 * a player stands). y is up. Node rocks are roughly 2 m across, so the default gap is 2.5 m.
 */

export type NodeKind = "stone" | "metal" | "sulfur";
/** Console spawn names for ore nodes. Unverified on RCE: check on the beta server. */
export const NODE_ENTITIES: Record<NodeKind, string> = { stone: "stone-ore", metal: "metal-ore", sulfur: "sulfur-ore" };
export const NODE_KINDS: { id: NodeKind; label: string }[] = [
  { id: "stone", label: "Stone" },
  { id: "metal", label: "Metal" },
  { id: "sulfur", label: "Sulfur" },
];

export const SHAPES = ["scatter", "pyramid", "spiral", "bridge", "house", "arena", "sign"] as const;
export type ShapeId = (typeof SHAPES)[number];
export const SHAPE_LABELS: Record<ShapeId, { label: string; hint: string }> = {
  scatter: { label: "Scatter", hint: "Random nodes around the spot, for maps that don't spawn enough." },
  pyramid: { label: "Pyramid", hint: "A solid stepped pyramid." },
  spiral: { label: "Spiral pyramid", hint: "A pyramid's outline, wound round as it climbs." },
  bridge: { label: "Bridge", hint: "A line of nodes from the spot to a second spot." },
  house: { label: "Node house", hint: "Hollow walls with a door gap, windows and a pointed roof." },
  arena: { label: "Arena", hint: "A round wall, several rows high, with gates. Good for PvP events." },
  sign: { label: "Node sign", hint: "Up to two lines of text written in nodes, standing up." },
};

/** The most spots one build may have, so a typo can't spawn ten thousand rocks. */
export const MAX_SPOTS = 1500;

export interface ShapeOptions {
  shape: ShapeId;
  /** Gap between nodes, metres. */
  gap?: number;
  /** Pyramid layers, arena rows, house floors. */
  size?: number;
  /** Scatter: how many and how far. */
  count?: number;
  radius?: number;
  /** House: outside width and depth in nodes. */
  width?: number;
  depth?: number;
  /** Bridge: the other end. */
  to?: Vec3;
  /** Sign: one or two lines. */
  text?: string;
  /** Turn the whole shape, degrees, around its origin. */
  rotation?: number;
  /** Seeded random for scatter, so tests are stable. */
  rand?: () => number;
}

const clampInt = (v: number | undefined, min: number, max: number, d: number) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v!))) : d);

export function buildShape(origin: Vec3, o: ShapeOptions): Vec3[] {
  const gap = Math.min(10, Math.max(1, o.gap ?? 2.5));
  let local: Vec3[];
  switch (o.shape) {
    case "scatter":
      local = scatter(clampInt(o.count, 1, 300, 30), Math.min(500, Math.max(5, o.radius ?? 60)), gap * 2, o.rand ?? Math.random);
      break;
    case "pyramid":
      local = pyramid(clampInt(o.size, 1, 12, 5), gap, false);
      break;
    case "spiral":
      local = pyramid(clampInt(o.size, 1, 16, 6), gap, true);
      break;
    case "bridge":
      return o.to ? bridge(origin, o.to, gap) : [];
    case "house":
      local = house(clampInt(o.width, 3, 15, 7), clampInt(o.depth, 3, 15, 6), clampInt(o.size, 1, 3, 2), gap);
      break;
    case "arena":
      local = arena(clampInt(o.radius, 10, 80, 30), clampInt(o.size, 1, 5, 3), gap);
      break;
    case "sign":
      local = sign(o.text ?? "", gap);
      break;
    default:
      return [];
  }
  const a = ((o.rotation ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const r = (v: number) => Math.round(v * 100) / 100;
  return local.slice(0, MAX_SPOTS).map((p) => ({ x: r(origin.x + p.x * c - p.z * s), y: r(origin.y + p.y), z: r(origin.z + p.x * s + p.z * c) }));
}

function scatter(count: number, radius: number, minGap: number, rand: () => number): Vec3[] {
  const out: Vec3[] = [];
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    const ang = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * radius;
    const p = { x: Math.cos(ang) * d, y: 0, z: Math.sin(ang) * d };
    if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= minGap)) out.push(p);
  }
  return out;
}

/** Layer 0 is (2n-1)² nodes; each layer up loses a ring. Spiral keeps only the outline, rising a little per node. */
function pyramid(layers: number, gap: number, spiral: boolean): Vec3[] {
  const out: Vec3[] = [];
  const h = gap * 0.8;
  for (let l = 0; l < layers; l++) {
    const half = layers - 1 - l;
    if (!spiral) {
      for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) out.push({ x: i * gap, y: l * h, z: j * gap });
      continue;
    }
    const ring = ringCells(half);
    ring.forEach(([i, j], k) => out.push({ x: i * gap, y: (l + k / Math.max(1, ring.length)) * h, z: j * gap }));
  }
  return out;
}

/** The outline of a (2n+1)² square, walked in order. */
function ringCells(n: number): [number, number][] {
  if (n === 0) return [[0, 0]];
  const out: [number, number][] = [];
  for (let i = -n; i < n; i++) out.push([i, -n]);
  for (let j = -n; j < n; j++) out.push([n, j]);
  for (let i = n; i > -n; i--) out.push([i, n]);
  for (let j = n; j > -n; j--) out.push([-n, j]);
  return out;
}

function bridge(a: Vec3, b: Vec3, gap: number): Vec3[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const n = Math.min(MAX_SPOTS, Math.max(1, Math.round(len / gap)));
  const r = (v: number) => Math.round(v * 100) / 100;
  return Array.from({ length: n + 1 }, (_, i) => ({ x: r(a.x + ((b.x - a.x) * i) / n), y: r(a.y + ((b.y - a.y) * i) / n), z: r(a.z + ((b.z - a.z) * i) / n) }));
}

/** Hollow box walls with a 2-high door gap at the front, a window on each side per floor, a floor between storeys and a stepped roof. */
function house(w: number, d: number, floors: number, gap: number): Vec3[] {
  const out: Vec3[] = [];
  const rowsPerFloor = 3;
  const x0 = -((w - 1) / 2);
  const z0 = -((d - 1) / 2);
  const mid = Math.floor(w / 2);
  for (let row = 0; row < floors * rowsPerFloor; row++) {
    const inFloor = row % rowsPerFloor;
    for (let i = 0; i < w; i++)
      for (let j = 0; j < d; j++) {
        const edge = i === 0 || j === 0 || i === w - 1 || j === d - 1;
        if (!edge) continue;
        if (row < 2 && j === 0 && i === mid) continue; // door
        if (inFloor === 1 && (j === 0 || j === d - 1) && (i === 1 || i === w - 2) && w > 4) continue; // windows front and back
        if (inFloor === 1 && (i === 0 || i === w - 1) && j === Math.floor(d / 2)) continue; // side windows
        out.push({ x: (x0 + i) * gap, y: row * gap * 0.8, z: (z0 + j) * gap });
      }
    if (inFloor === rowsPerFloor - 1 && row < floors * rowsPerFloor - 1)
      for (let i = 1; i < w - 1; i++) for (let j = 1; j < d - 1; j++) out.push({ x: (x0 + i) * gap, y: (row + 0.5) * gap * 0.8, z: (z0 + j) * gap });
  }
  const top = floors * rowsPerFloor * gap * 0.8;
  for (let l = 0; ; l++) {
    const wi = w - 2 * l;
    const di = d - 2 * l;
    if (wi <= 0 || di <= 0) break;
    for (let i = 0; i < wi; i++) for (let j = 0; j < di; j++) if (i === 0 || j === 0 || i === wi - 1 || j === di - 1) out.push({ x: (x0 + l + i) * gap, y: top + l * gap * 0.8, z: (z0 + l + j) * gap });
  }
  return out;
}

/** A ring wall `rows` high with four 3-node gates. */
function arena(radius: number, rows: number, gap: number): Vec3[] {
  const out: Vec3[] = [];
  const n = Math.max(12, Math.round((2 * Math.PI * radius) / gap));
  const gateEvery = n / 4;
  for (let k = 0; k < n; k++) {
    const inGate = [0, 1, 2, 3].some((g) => Math.abs(k - g * gateEvery) < 1.5 || Math.abs(k - n - g * gateEvery) < 1.5);
    const a = (k / n) * Math.PI * 2;
    for (let r = 0; r < rows; r++) {
      if (inGate && r < 2) continue;
      out.push({ x: Math.cos(a) * radius, y: r * gap * 0.8, z: Math.sin(a) * radius });
    }
  }
  return out;
}

// 5×7 pixel letters, top row first. KOBA's own set.
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10011", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10011", "10101", "10101", "10101", "11001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  ".": ["00000", "00000", "00000", "00000", "00000", "00000", "00100"],
  ",": ["00000", "00000", "00000", "00000", "00000", "00100", "01000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  ":": ["00000", "00100", "00000", "00000", "00000", "00100", "00000"],
  "'": ["00100", "00100", "00000", "00000", "00000", "00000", "00000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "#": ["01010", "11111", "01010", "01010", "01010", "11111", "01010"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};
export const SIGN_CHARS = Object.keys(FONT).join("");
export const SIGN_MAX_LINE = 16;

/** Cleans sign text: capitals, two lines, characters the font has. */
export function cleanSignText(text: string): string[] {
  return text
    .toUpperCase()
    .split(/\r?\n|\|/)
    .slice(0, 2)
    .map((l) => [...l].filter((ch) => ch in FONT).join("").trim().slice(0, SIGN_MAX_LINE))
    .filter(Boolean);
}

/** Text standing up, centred on the origin along x, the bottom line on the ground. */
function sign(text: string, gap: number): Vec3[] {
  const lines = cleanSignText(text);
  const out: Vec3[] = [];
  lines.forEach((line, li) => {
    const width = line.length * 6 - 1;
    const base = (lines.length - 1 - li) * 9; // rows above ground for this line
    [...line].forEach((ch, ci) =>
      FONT[ch]!.forEach((row, ri) =>
        [...row].forEach((bit, bi) => {
          if (bit === "1") out.push({ x: (ci * 6 + bi - width / 2) * gap, y: (base + 6 - ri) * gap * 0.9, z: 0 });
        }),
      ),
    );
  });
  return out;
}
