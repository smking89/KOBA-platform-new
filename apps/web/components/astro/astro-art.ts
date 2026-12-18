// KOBA Astro animated looks: the art for avatar decorations and card effects, as plain data so the site, the KOBA
// app and KOBA Rivals draw exactly the same thing (each app turns it into SVG with its own animation code).
// All of it is KOBA's own art, drawn here in code. The same file is copied into every app: keep the copies identical.
//
// Decorations are drawn in a 120 x 120 box with the avatar as the circle of radius 40 in the middle, so the art can
// spill 20 units past the avatar on every side. Effects are particles laid over the whole card.

export type Paint = string | { lin: string[]; x1?: number; y1?: number; x2?: number; y2?: number } | { rad: string[] };
export type Shape = {
  /** An SVG path, or a circle / ellipse. */
  d?: string;
  c?: [number, number, number];
  e?: [number, number, number, number];
  fill?: Paint;
  stroke?: Paint;
  w?: number;
  o?: number;
  cap?: "round";
};
/** How a layer moves: spin turns it around the avatar's middle, the rest move it in place. */
export type Motion = "spin" | "spinBack" | "bob" | "sway" | "pulse" | "flicker" | "breathe" | "drop";
export type Layer = { shapes: Shape[]; motion?: Motion; dur?: number; delay?: number };

const C = 60;
const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
const pt = (r: number, deg: number, cx = C, cy = C): [number, number] => [Math.round((cx + r * Math.cos(rad(deg))) * 100) / 100, Math.round((cy + r * Math.sin(rad(deg))) * 100) / 100];
const f = (n: number) => Math.round(n * 10) / 10;
const P = (...pts: [number, number][]) => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L")} Z`;

/** A crystal shard pointing out from the avatar: two faces, so it reads as cut stone. */
function shard(deg: number, base: number, len: number, wide: number, light: string, mid: string, dark: string): Shape[] {
  const tip = pt(base + len, deg);
  const l = pt(base, deg - wide);
  const r = pt(base, deg + wide);
  const sl = pt(base + len * 0.62, deg - wide * 0.8);
  const sr = pt(base + len * 0.62, deg + wide * 0.8);
  const spine = pt(base + len * 0.55, deg);
  return [
    { d: P(l, sl, tip, sr, r), fill: { lin: [light, mid, dark], x1: 0, y1: 0, x2: 1, y2: 1 }, stroke: dark, w: 0.8 },
    { d: P(l, sl, tip, spine), fill: light, o: 0.55 },
  ];
}

/** A flame tongue licking out from the avatar's edge. */
function tongue(deg: number, base: number, len: number, wide: number): string {
  const a = pt(base, deg - wide);
  const b = pt(base, deg + wide);
  const tip = pt(base + len, deg + wide * 0.6);
  const c1 = pt(base + len * 0.55, deg - wide * 1.1);
  const c2 = pt(base + len * 0.5, deg + wide * 1.6);
  return `M${f(a[0])} ${f(a[1])} Q${f(c1[0])} ${f(c1[1])} ${f(tip[0])} ${f(tip[1])} Q${f(c2[0])} ${f(c2[1])} ${f(b[0])} ${f(b[1])} Z`;
}

/** A leaf at a point, pointing along deg. */
function leaf(x: number, y: number, deg: number, size: number): string {
  const tip = pt(size, deg, x, y);
  const l = pt(size * 0.45, deg - 50, x, y);
  const r = pt(size * 0.45, deg + 50, x, y);
  return `M${f(x)} ${f(y)} Q${f(l[0])} ${f(l[1])} ${f(tip[0])} ${f(tip[1])} Q${f(r[0])} ${f(r[1])} ${f(x)} ${f(y)} Z`;
}

/** A five-petal flower. */
function flower(x: number, y: number, s: number, petal: string, heart: string): Shape[] {
  const out: Shape[] = [];
  for (let i = 0; i < 5; i++) {
    const [px, py] = pt(s * 0.62, i * 72, x, y);
    out.push({ c: [px, py, s * 0.5], fill: petal, stroke: "#b0204f", w: 0.4 });
  }
  out.push({ c: [x, y, s * 0.36], fill: heart });
  return out;
}

/** A four-point sparkle star. */
export function sparkle(x: number, y: number, s: number): string {
  const k = s * 0.22;
  return `M${f(x)} ${f(y - s)} Q${f(x + k)} ${f(y - k)} ${f(x + s)} ${f(y)} Q${f(x + k)} ${f(y + k)} ${f(x)} ${f(y + s)} Q${f(x - k)} ${f(y + k)} ${f(x - s)} ${f(y)} Q${f(x - k)} ${f(y - k)} ${f(x)} ${f(y - s)} Z`;
}

/** A lightning zig-zag between two points. */
function bolt(a: [number, number], b: [number, number], kinks: number, amp: number): string {
  const pts: [number, number][] = [a];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < kinks; i++) {
    const t = i / kinks;
    const side = i % 2 ? amp : -amp;
    pts.push([a[0] + dx * t + (-dy / len) * side, a[1] + dy * t + (dx / len) * side]);
  }
  pts.push(b);
  return `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L")}`;
}

const ring = (r: number, from: number, to: number) => {
  const [x1, y1] = pt(r, from);
  const [x2, y2] = pt(r, to);
  return `M${f(x1)} ${f(y1)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${f(x2)} ${f(y2)}`;
};

// ── Decorations ──

function radtown(): Layer[] {
  const G = ["#f4ffc8", "#9dff3a", "#1f7a1f"] as const;
  const big = [
    [205, 30, 11], [228, 22, 9], [182, 20, 8], [250, 14, 7], [160, 14, 7], [318, 26, 10], [340, 17, 7], [296, 13, 6], [30, 13, 6], [128, 12, 6],
  ] as const;
  const glow: Shape[] = big.slice(0, 7).map(([deg, l]) => ({ c: [...pt(38 + l * 0.45, deg), l * 0.75] as [number, number, number], fill: { rad: ["rgba(190,255,90,0.6)", "rgba(157,255,58,0)"] } }));
  const rocks: Shape[] = [
    { d: "M10 104 Q14 90 28 92 Q34 84 44 92 Q50 100 46 110 Q30 118 12 112 Z", fill: { lin: ["#4a4f45", "#23261f"], x1: 0, y1: 0, x2: 0, y2: 1 }, stroke: "#141611", w: 0.8 },
    { d: "M84 22 Q92 12 104 16 Q114 20 110 30 Q100 34 90 30 Z", fill: { lin: ["#4a4f45", "#23261f"], x1: 0, y1: 0, x2: 0, y2: 1 }, stroke: "#141611", w: 0.8 },
  ];
  const shards = big.flatMap(([deg, l, w]) => shard(deg, 35, l, w, ...G));
  return [
    { shapes: glow, motion: "breathe", dur: 2.4 },
    { shapes: [{ d: ring(41, 0, 359.9), stroke: "#9dff3a", w: 6, o: 0.22 }, { d: ring(41, 0, 359.9), stroke: "#c8ff6a", w: 1.6, o: 0.9 }, ...rocks, ...shards] },
    { shapes: [{ c: [22, 84, 2.6], fill: "#f4ffc8" }, { c: [104, 40, 2.2], fill: "#f4ffc8" }, { c: [30, 18, 1.8], fill: "#9dff3a" }, { c: [112, 70, 1.6], fill: "#c8ff6a" }], motion: "flicker", dur: 1.6 },
  ];
}

function forge(): Layer[] {
  const outer = [180, 205, 230, 255, 130, 155, 280, 305, 330, 105, 355, 80];
  const t = (degs: number[], len: number, wide: number, color: Paint) => degs.map((d, i) => ({ d: tongue(d, 37, len + (i % 3) * 5, wide), fill: color }));
  return [
    { shapes: [{ d: ring(42, 0, 359.9), stroke: "#ff6a00", w: 9, o: 0.28 }], motion: "breathe", dur: 1.4 },
    { shapes: t(outer, 21, 10, { lin: ["#ffd36b", "#ff6a00", "#b80300"], x1: 0.5, y1: 1, x2: 0.5, y2: 0 }), motion: "flicker", dur: 0.9 },
    { shapes: t(outer.map((d) => d + 11), 12, 6, { lin: ["#fff3a6", "#ffc531", "#ff6a00"], x1: 0.5, y1: 1, x2: 0.5, y2: 0 }), motion: "sway", dur: 1.3 },
    { shapes: [{ d: ring(40, 100, 340), stroke: { lin: ["#ffc531", "#ff6a00", "#f80801"] }, w: 3.2 }] },
  ];
}

function frost(): Layer[] {
  const ice = ["#ffffff", "#a8e8ff", "#2b8cff"] as const;
  const shards = ([[350, 24, 7], [10, 16, 6], [330, 14, 5], [30, 12, 5], [160, 18, 6], [185, 26, 7], [210, 14, 5], [95, 10, 5], [265, 11, 5]] as const).flatMap(([d, l, w]) => shard(d, 37, l, w, ...ice));
  return [
    { shapes: [{ d: ring(41, 0, 359.9), stroke: "#cff4ff", w: 3.5, o: 0.8 }, { d: ring(41, 0, 359.9), stroke: "#ffffff", w: 1, o: 0.9 }, ...shards] },
    { shapes: [{ d: sparkle(96, 20, 6), fill: "#ffffff" }, { d: sparkle(18, 84, 4.5), fill: "#cff4ff" }, { d: sparkle(102, 96, 3.5), fill: "#ffffff" }], motion: "pulse", dur: 1.8 },
  ];
}

function jungle(): Layer[] {
  const vine = (from: number, to: number, r: number) => {
    const pts: string[] = [];
    for (let d = from; d <= to; d += 6) {
      const [x, y] = pt(r + Math.sin(d / 9) * 3, d);
      pts.push(`${f(x)} ${f(y)}`);
    }
    return `M${pts.join(" L")}`;
  };
  const leaves: Shape[] = [];
  for (let d = 120; d <= 400; d += 22) {
    const [x, y] = pt(42, d);
    leaves.push({ d: leaf(x, y, d + (d % 44 ? 40 : -40), 17), fill: { lin: ["#c8ff8a", "#5fcf4a", "#1f6a2a"], x1: 0, y1: 0, x2: 1, y2: 1 }, stroke: "#1a5a24", w: 0.5 });
  }
  return [
    { shapes: [{ d: vine(120, 400, 42), stroke: "#1f4f22", w: 5, cap: "round" }, { d: vine(120, 400, 42), stroke: "#7fdc5a", w: 1.8, cap: "round" }, { d: vine(300, 470, 47), stroke: "#2a6a2a", w: 2.6, cap: "round" }] },
    { shapes: leaves, motion: "sway", dur: 3.2 },
    { shapes: [...flower(22, 28, 8, "#ff8ab0", "#ffd36b"), ...flower(102, 94, 7, "#ff5a8a", "#fff3a6"), ...flower(14, 74, 5.5, "#ffb0c8", "#ffd36b"), ...flower(96, 16, 5, "#ffb0c8", "#ffd36b")], motion: "breathe", dur: 2.6 },
  ];
}

function tide(): Layer[] {
  const crest = "M8 92 C4 70 10 40 30 24 C46 12 70 8 88 16 C104 24 110 40 100 48 C92 54 82 46 88 38 C94 30 80 22 66 24 C48 28 34 44 30 64 C27 80 34 96 44 104 Z";
  return [
    { shapes: [{ d: crest, fill: { lin: ["#9ff0ff", "#2bb8e8", "#0c5aa8"], x1: 1, y1: 0, x2: 0, y2: 1 }, stroke: "#073e7a", w: 0.8, o: 0.95 }, { d: "M14 88 C12 66 20 44 36 30 C52 18 72 14 86 20", stroke: "#e8fdff", w: 2.2, cap: "round", o: 0.8 }] },
    { shapes: [{ c: [92, 42, 4.5], fill: "#ffffff" }, { c: [99, 36, 3], fill: "#ffffff" }, { c: [86, 48, 2.6], fill: "#e8fdff" }, { c: [8, 96, 4], fill: "#ffffff" }, { c: [16, 104, 3], fill: "#e8fdff" }], motion: "bob", dur: 2.2 },
    { shapes: [{ c: [104, 70, 3], stroke: "#cff4ff", w: 1 }, { c: [110, 84, 2], stroke: "#cff4ff", w: 1 }, { c: [100, 100, 2.5], stroke: "#cff4ff", w: 1 }], motion: "drop", dur: 2.8 },
  ];
}

function airdrop(): Layer[] {
  // A big striped parachute up and to the right, the crate hanging off the avatar's shoulder, red signal smoke
  // pouring out of it and trailing down the left side.
  const canopy = "M58 26 Q86 -10 118 26 Q111 20 104 26 Q97 18 88 26 Q79 18 72 26 Q65 20 58 26 Z";
  const puffs: Shape[] = ([[100, 74, 8], [106, 90, 10], [98, 106, 12], [80, 114, 13], [58, 116, 13], [36, 112, 12], [18, 102, 10], [8, 86, 8]] as const).map(([x, y, r], i) => ({ c: [x, y, r], fill: { rad: [i < 3 ? "rgba(255,60,40,0.85)" : "rgba(248,8,1,0.6)", "rgba(248,8,1,0)"] } }));
  return [
    { shapes: puffs, motion: "breathe", dur: 2.2 },
    {
      shapes: [
        { d: canopy, fill: { lin: ["#ffffff", "#d9d9d9"], x1: 0, y1: 0, x2: 0, y2: 1 }, stroke: "#5a5a5a", w: 0.9 },
        { d: "M72 26 Q76 6 88 0.5 Q83 12 88 26 Z", fill: "#f80801" },
        { d: "M104 26 Q103 8 92 1 Q98 12 104 26 Z", fill: "#f80801" },
        { d: "M59 26 L79 48 M88 26 L88 48 M117 26 L97 48", stroke: "#3a3a3a", w: 0.8 },
        { d: "M76 46 h24 v20 h-24 Z", fill: { lin: ["#e0b87e", "#8a5f30"], x1: 0, y1: 0, x2: 1, y2: 1 }, stroke: "#3d2810", w: 1.2 },
        { d: "M76 56 h24 M84 46 v20 M92 46 v20", stroke: "#3d2810", w: 1.1 },
        { d: "M80 49 h4 v4 h-4 Z", fill: "#f80801" },
        { c: [99, 67, 2.4], fill: "#f80801", stroke: "#3d2810", w: 0.5 },
        { c: [88, 56, 2], fill: "#ffc531", stroke: "#3d2810", w: 0.5 },
      ],
      motion: "sway",
      dur: 3,
    },
    { shapes: [{ c: [99, 68, 3], fill: "#ffe0d0" }, { c: [16, 92, 1.8], fill: "#ff8a7e" }, { c: [70, 118, 1.6], fill: "#ff8a7e" }], motion: "flicker", dur: 1.2 },
  ];
}

function neonk(): Layer[] {
  const d = P([60, 3], [117, 60], [60, 117], [3, 60]);
  const k = "M53 101 L53 115 M53 108 L61 101 M53 108 L61 115";
  return [
    { shapes: [{ d, stroke: "#f80801", w: 10, o: 0.2 }, { d, stroke: "#ff3b5c", w: 5, o: 0.45 }, { d, stroke: "#ff3b5c", w: 2.6 }, { d, stroke: "#ffffff", w: 1 }, { c: [57, 108, 9], fill: "#14081e", stroke: "#ff3b5c", w: 1.6 }, { d: k, stroke: "#ffffff", w: 2, cap: "round" }], motion: "breathe", dur: 1.8 },
    { shapes: [{ d: bolt([60, 3], [117, 60], 5, 3), stroke: "#8fe3ff", w: 1.3 }, { d: bolt([3, 60], [60, 117], 5, 3), stroke: "#8fe3ff", w: 1.3 }], motion: "flicker", dur: 0.7 },
    { shapes: [{ d: bolt([117, 60], [60, 117], 4, 3), stroke: "#ffffff", w: 1.1 }, { d: bolt([60, 3], [3, 60], 4, 3), stroke: "#ffffff", w: 1.1 }], motion: "flicker", dur: 0.9, delay: 0.35 },
  ];
}

function crown(): Layer[] {
  const body = "M36 26 L40 6 L50 18 L60 2 L70 18 L80 6 L84 26 Z";
  return [
    {
      shapes: [
        { d: body, fill: { lin: ["#fff3a6", "#ffc531", "#c06a00"], x1: 0, y1: 0, x2: 0, y2: 1 }, stroke: "#7a3d00", w: 1 },
        { d: "M35 24 h50 v6 h-50 Z", fill: { lin: ["#ffc531", "#e98b00"] }, stroke: "#7a3d00", w: 0.8 },
        { c: [60, 27, 2.6], fill: "#f80801", stroke: "#fff", w: 0.5 },
        { c: [47, 27, 1.8], fill: "#2b8cff" },
        { c: [73, 27, 1.8], fill: "#2b8cff" },
        { c: [40, 6, 2], fill: "#f80801" },
        { c: [60, 2, 2.2], fill: "#f80801" },
        { c: [80, 6, 2], fill: "#f80801" },
      ],
      motion: "bob",
      dur: 2.4,
    },
    { shapes: [{ d: sparkle(84, 8, 6), fill: "#ffffff" }, { d: sparkle(38, 18, 3.5), fill: "#fff3a6" }], motion: "pulse", dur: 1.6 },
  ];
}

function halo(): Layer[] {
  const stars: Shape[] = [0, 72, 144, 216, 288].map((d, i) => {
    const [x, y] = pt(52, d);
    return { d: sparkle(x, y, i % 2 ? 3 : 4.5), fill: i % 2 ? "#8fe3ff" : "#ffffff" };
  });
  return [
    { shapes: [{ d: "M3 64 A57 15 0 0 1 117 56", stroke: "#8fe3ff", w: 1.2, o: 0.45 }, { d: "M3 64 A57 15 0 0 0 117 56", stroke: "#b65cff", w: 7, o: 0.3 }, { d: "M3 64 A57 15 0 0 0 117 56", stroke: { lin: ["#ffffff", "#8fe3ff", "#b65cff", "#ffc531"] }, w: 3.2 }, { c: [104, 30, 7], fill: { lin: ["#ffc531", "#f80801", "#5b1aa8"], x1: 0, y1: 0, x2: 1, y2: 1 } }, { e: [104, 30, 11, 2.6], stroke: "#fff3a6", w: 1 }] },
    { shapes: stars, motion: "spin", dur: 14 },
  ];
}

/** Every animated decoration, by its look's fx. */
export const DECORATIONS: Record<string, Layer[]> = {
  crystals: radtown(),
  flame: forge(),
  ice: frost(),
  vines: jungle(),
  wave: tide(),
  airdrop: airdrop(),
  neonk: neonk(),
  crown: crown(),
  halo: halo(),
};

// ── Card effects: particles over the whole card ──

export type ParticleShape = "dot" | "glow" | "ring" | "star" | "flake" | "rect" | "bolt" | "puff" | "streak" | "trefoil";
export type ParticleMove = "fall" | "rise" | "twinkle" | "wander" | "streak";
export type EffectSpec = { shape: ParticleShape; move: ParticleMove; count: number; size: [number, number]; dur: [number, number]; colors: string[] };
export type Particle = { x: number; y: number; size: number; dur: number; delay: number; color: string; sway: number; spin: number; shape: ParticleShape; move: ParticleMove };

export const EFFECTS: Record<string, EffectSpec[]> = {
  radiation: [
    { shape: "glow", move: "rise", count: 14, size: [4, 9], dur: [5, 9], colors: ["#d8ff7a", "#9dff3a"] },
    { shape: "trefoil", move: "twinkle", count: 3, size: [12, 16], dur: [2.5, 4], colors: ["#9dff3a"] },
  ],
  embers: [{ shape: "glow", move: "rise", count: 24, size: [3, 7], dur: [3, 6], colors: ["#ffd36b", "#ff6a00", "#f80801"] }],
  snow: [{ shape: "flake", move: "fall", count: 28, size: [4, 10], dur: [5, 10], colors: ["#ffffff", "#cfefff"] }],
  fireflies: [{ shape: "glow", move: "wander", count: 16, size: [5, 9], dur: [3, 6], colors: ["#fffbb0", "#e8ff6a"] }],
  bubbles: [{ shape: "ring", move: "rise", count: 16, size: [6, 14], dur: [4, 8], colors: ["#ffffff", "#9ff0ff"] }],
  smoke: [{ shape: "puff", move: "rise", count: 10, size: [28, 56], dur: [5, 8], colors: ["#f80801", "#ff5a4e", "#8a0300"] }],
  sparks: [{ shape: "bolt", move: "twinkle", count: 10, size: [12, 20], dur: [0.8, 1.6], colors: ["#ffffff", "#8fe3ff", "#ff3b5c"] }],
  stars: [{ shape: "star", move: "twinkle", count: 22, size: [4, 10], dur: [1.6, 3.4], colors: ["#ffffff", "#fff3a6", "#8fe3ff"] }],
  confetti: [{ shape: "rect", move: "fall", count: 30, size: [5, 9], dur: [3, 6], colors: ["#ffc531", "#f80801", "#8fe3ff", "#6ff0b0", "#b65cff"] }],
  comets: [
    { shape: "streak", move: "streak", count: 4, size: [40, 70], dur: [3, 5], colors: ["#ffffff", "#8fe3ff", "#b65cff"] },
    { shape: "star", move: "twinkle", count: 10, size: [2, 5], dur: [2, 4], colors: ["#ffffff", "#b65cff"] },
  ],
};

/** The same particles every time for an effect (x and y in % of the card, size in px, times in seconds). */
export function particles(fx: string): Particle[] {
  const specs = EFFECTS[fx];
  if (!specs) return [];
  let seed = [...fx].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = ([a, b]: [number, number]) => a + (b - a) * rnd();
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const out: Particle[] = [];
  for (const s of specs) {
    for (let i = 0; i < s.count; i++) {
      const dur = between(s.dur);
      out.push({ x: r2(rnd() * 100), y: r2(rnd() * 100), size: r2(between(s.size)), dur: r2(dur), delay: r2(-rnd() * dur), color: s.colors[i % s.colors.length]!, sway: r2((rnd() - 0.5) * 30), spin: r2((rnd() - 0.5) * 720), shape: s.shape, move: s.move });
    }
  }
  return out;
}

/** The SVG for one particle, drawn in a 24 x 24 box. */
export function particleShapes(shape: ParticleShape, color: string): Shape[] {
  switch (shape) {
    case "dot": return [{ c: [12, 12, 10], fill: color }];
    case "glow": return [{ c: [12, 12, 12], fill: { rad: [color, "rgba(0,0,0,0)"] } }, { c: [12, 12, 4], fill: "#ffffff", o: 0.85 }];
    case "ring": return [{ c: [12, 12, 10], stroke: color, w: 1.6, fill: "rgba(255,255,255,0.08)" }, { c: [8, 8, 2], fill: "#ffffff", o: 0.8 }];
    case "star": return [{ d: sparkle(12, 12, 11), fill: color }];
    case "flake": return [{ d: "M12 1 V23 M2.5 6.5 L21.5 17.5 M2.5 17.5 L21.5 6.5", stroke: color, w: 2.2, cap: "round" }];
    case "rect": return [{ d: "M6 3 h12 v18 h-12 Z", fill: color }];
    case "bolt": return [{ d: "M14 1 L6 13 L12 13 L9 23 L19 9 L13 9 Z", fill: color, stroke: "#ffffff", w: 0.6 }];
    case "puff": return [{ c: [12, 12, 12], fill: { rad: [color, "rgba(0,0,0,0)"] }, o: 0.55 }];
    case "streak": return [{ d: "M1 12 L22 11 L23 12 L22 13 Z", fill: { lin: ["rgba(255,255,255,0)", color, "#ffffff"] } }];
    case "trefoil": return [{ c: [12, 12, 11], fill: "#e8ff3a", stroke: "#1a1a00", w: 1 }, { d: "M12 12 L6.5 3.5 A10 10 0 0 0 2 12 Z M12 12 L17.5 3.5 A10 10 0 0 1 22 12 Z M12 12 L7 20.5 A10 10 0 0 0 17 20.5 Z", fill: "#1a1a00" }, { c: [12, 12, 2], fill: "#1a1a00" }];
  }
}

/** The diamond tile drawn behind the "Drifting diamonds" card, 40 x 40. */
export const DIAMOND_TILE = "M20 2 L38 20 L20 38 L2 20 Z";
