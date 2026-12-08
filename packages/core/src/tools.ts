/**
 * Free tools for RCE owners: world generation boot commands, random seeds and log parsers.
 * Browser-safe (no Node or Prisma imports). Settings and defaults come from the official
 * community servers docs, feature-guides/world-generation.
 */

export type GenParam = { key: string; group: string; label: string; hint: string; def: number; min: number; max: number; step: number };
export type NoiseValue = { oct: number; freq: number; amp: number; offset: number };
export type NoiseParam = { key: string; label: string; def: NoiseValue };

const p = (key: string, group: string, label: string, hint: string, def: number, min: number, max: number, step: number): GenParam => ({ key, group, label, hint, def, min, max, step });

export const GEN_GROUPS = ["Height", "Smoothness", "Coast and water", "Centre and edges", "Cliffs and rocks", "Biomes", "Rivers and roads"] as const;

export const GEN_PARAMS: GenParam[] = [
  p("terrain.elevation_plain", "Height", "Plains height", "How high flat land rises.", 0.05, 0, 1, 0.005),
  p("terrain.elevation_hill", "Height", "Hills height", "How tall hills get.", 0.5, 0, 2, 0.01),
  p("terrain.elevation_mountain", "Height", "Mountains height", "How tall mountains get. 0 keeps the default island shape.", 0, 0, 2, 0.01),
  p("terrain.fade_plain", "Smoothness", "Plains blend", "How gently plains blend into the land around them.", 0.25, 0, 5, 0.05),
  p("terrain.fade_hill", "Smoothness", "Hills blend", "How gently hills blend into the land around them.", 0.75, 0, 5, 0.05),
  p("terrain.fade_mountain", "Smoothness", "Mountains blend", "How gently mountains blend into the land around them.", 2.75, 0, 10, 0.05),
  p("terrain.beach_slope", "Coast and water", "Beach slope", "How gently beaches slope into the sea.", 0.002, 0, 0.05, 0.001),
  p("terrain.ocean_level0", "Coast and water", "Ocean level low", "Lower ocean threshold.", -0.1, -1, 1, 0.01),
  p("terrain.ocean_level1", "Coast and water", "Ocean level high", "Upper ocean threshold.", 0.1, -1, 1, 0.01),
  p("terrain.center_bump", "Centre and edges", "Centre bump", "Raises land towards the middle of the map.", 1, 0, 5, 0.1),
  p("terrain.center_falloff", "Centre and edges", "Centre falloff", "How far from the centre the bump fades out.", 800, 0, 3000, 50),
  p("terrain.center_padding", "Centre and edges", "Centre padding", "Flat space kept around the centre.", 0.1, 0, 1, 0.01),
  p("terrain.border_falloff", "Centre and edges", "Edge falloff", "How far from the map edge land drops into sea.", 800, 0, 3000, 50),
  p("terrain.border_padding", "Centre and edges", "Edge padding", "Flat space kept at the map edge.", 0, 0, 1, 0.01),
  p("decor.place_cliffs", "Cliffs and rocks", "Cliffs", "1 places cliffs, 0 turns them off.", 1, 0, 1, 1),
  p("decor.place_rock_formations", "Cliffs and rocks", "Rock formations", "1 places rock formations, 0 turns them off.", 1, 0, 1, 1),
  p("decor.decor_spawn_slope", "Cliffs and rocks", "Decor max slope", "Steepest slope that decoration can spawn on.", 40, 0, 90, 1),
  p("decor.jutting_cliff_distance", "Cliffs and rocks", "Cliff reach", "How far cliffside rocks spawn from cliff edges.", 20, 0, 100, 1),
  p("decor.rock_formation_large_density", "Cliffs and rocks", "Large rocks density", "Lower numbers mean more large rocks.", 300, 0, 5000, 10),
  p("biome.percentage_arid", "Biomes", "Desert share", "The four biome shares must add up to 1.", 0.4, 0, 1, 0.05),
  p("biome.percentage_temperate", "Biomes", "Temperate share", "The four biome shares must add up to 1.", 0.15, 0, 1, 0.05),
  p("biome.percentage_tundra", "Biomes", "Tundra share", "The four biome shares must add up to 1.", 0.15, 0, 1, 0.05),
  p("biome.percentage_artic", "Biomes", "Snow share", "The four biome shares must add up to 1.", 0.3, 0, 1, 0.05),
  p("river.enable_river", "Rivers and roads", "Rivers", "1 makes rivers, 0 turns them off.", 1, 0, 1, 1),
  p("road.enable_road", "Rivers and roads", "Roads", "1 makes roads, 0 turns them off.", 1, 0, 1, 1),
];

const n = (key: string, label: string, oct: number, freq: number, amp: number, offset: number): NoiseParam => ({ key, label, def: { oct, freq, amp, offset } });
export const NOISE_PARAMS: NoiseParam[] = [
  n("terrain.noise_base_shape", "Island shape", 6, 0.3, 0.5, 0),
  n("terrain.noise_base_land", "Land", 6, 1, 4, -0.4),
  n("terrain.noise_base_lake", "Lakes", 6, 0.5, 0.3, -0.15),
  n("terrain.noise_south_plain", "South plains", 8, 1, 0.025, -0.02),
  n("terrain.noise_south_hill", "South hills", 8, 1, 0.03, -0.02),
  n("terrain.noise_north_plain", "North plains", 8, 1, 0.025, 0),
  n("terrain.noise_north_hill", "North hills", 8, 1, 0.03, 0),
  n("terrain.noise_mid_plain", "Middle plains", 8, 1, 0.035, -0.01),
  n("terrain.noise_mid_hill", "Middle hills", 8, 1, 0.04, -0.01),
  n("terrain.noise_mountain", "Mountains", 8, 1, 0.07, 0),
];
export const FLAT_NOISE: NoiseValue = { oct: 1, freq: 0, amp: 0, offset: 0 };

export type GenValues = { params: Record<string, number>; noise: Record<string, NoiseValue>; oceanLevel: number };

export function defaultGen(): GenValues {
  return {
    params: Object.fromEntries(GEN_PARAMS.map((x) => [x.key, x.def])),
    noise: Object.fromEntries(NOISE_PARAMS.map((x) => [x.key, { ...x.def }])),
    oceanLevel: 0,
  };
}

const num = (v: number) => String(Math.round(v * 100000) / 100000);
const noiseText = (v: NoiseValue) => `oct=${Math.round(v.oct)},freq=${num(v.freq)},amp=${num(v.amp)},offset=${num(v.offset)}`;
const sameNoise = (a: NoiseValue, b: NoiseValue) => noiseText(a) === noiseText(b);

/** Problems that would break generation, in plain words. */
export function checkGen(v: GenValues): string[] {
  const out: string[] = [];
  const biomes = ["arid", "temperate", "tundra", "artic"].reduce((s, b) => s + (v.params[`biome.percentage_${b}`] ?? 0), 0);
  if (Math.abs(biomes - 1) > 0.001) out.push(`Biome shares add up to ${num(biomes)}. They must add up to 1.`);
  for (const x of GEN_PARAMS) {
    const val = v.params[x.key];
    if (val === undefined || !Number.isFinite(val) || val < x.min || val > x.max) out.push(`${x.label} must be between ${x.min} and ${x.max}.`);
  }
  for (const x of NOISE_PARAMS) {
    const val = v.noise[x.key];
    if (!val || ![val.oct, val.freq, val.amp, val.offset].every(Number.isFinite) || val.oct < 1 || val.oct > 12) out.push(`${x.label} noise needs 1 to 12 octaves and numbers for the rest.`);
  }
  if (!Number.isInteger(v.oceanLevel) || v.oceanLevel < 0 || v.oceanLevel > 1000) out.push("Ocean level must be a whole number from 0 to 1000.");
  return out;
}

/**
 * Boot command lines, one per setting. Only changed settings, unless `all` (GPORTAL keeps
 * entered generation commands, so going back to a default means entering the default again).
 */
export function genCommands(v: GenValues, all = false): string[] {
  const lines: string[] = [];
  for (const x of GEN_PARAMS) {
    const val = v.params[x.key] ?? x.def;
    if (all || num(val) !== num(x.def)) lines.push(`--${x.key} ${num(val)}`);
  }
  for (const x of NOISE_PARAMS) {
    const val = v.noise[x.key] ?? x.def;
    if (all || !sameNoise(val, x.def)) lines.push(`--${x.key} ${noiseText(val)}`);
  }
  if (all || v.oceanLevel !== 0) lines.push(`env.oceanlevel ${v.oceanLevel}`);
  return lines;
}

/** Map sizes the server settings allow, 1k to 3.5k in 0.5k steps. */
/** Console servers go up to 4.5k (koba, 2026-12-08). */
export const WORLD_SIZES = [1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500];
export const SEED_MAX = 2147483647;

/** A random seed from 1 to 2147483647 (any whole number is a valid seed; this keeps to the safe 32-bit range). */
export function randomSeed(rand: () => number = Math.random): number {
  return 1 + Math.floor(rand() * SEED_MAX);
}
export function isSeed(text: string): boolean {
  return /^\d{1,10}$/.test(text.trim()) && Number(text) >= 0 && Number(text) <= SEED_MAX;
}

// ---- Log parser generator ----

export type FieldKind = "name" | "number" | "word" | "text";
export type ParserField = { start: number; end: number; name: string; kind: FieldKind };
export const FIELD_PATTERNS: Record<FieldKind, string> = {
  name: ".+?",
  number: "-?\\d+(?:\\.\\d+)?",
  word: "\\S+",
  text: ".*",
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const FIELD_NAME = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;

/** Builds a regex with named groups from a sample line and the parts marked as fields. */
export function buildParser(sample: string, fields: ParserField[]): { pattern: string; error?: string } {
  const sorted = [...fields].sort((a, b) => a.start - b.start);
  const names = new Set<string>();
  let at = 0;
  let out = "^";
  for (const f of sorted) {
    if (!FIELD_NAME.test(f.name)) return { pattern: "", error: `"${f.name}" is not a valid field name. Use letters, digits and _.` };
    if (names.has(f.name)) return { pattern: "", error: `Two fields are called "${f.name}".` };
    if (f.start < at || f.end <= f.start || f.end > sample.length) return { pattern: "", error: "Fields can't overlap." };
    names.add(f.name);
    out += escapeRe(sample.slice(at, f.start)).replace(/\d+/g, "\\d+");
    out += `(?<${f.name}>${FIELD_PATTERNS[f.kind]})`;
    at = f.end;
  }
  out += `${escapeRe(sample.slice(at)).replace(/\d+/g, "\\d+")}$`;
  return { pattern: out };
}

/** Runs a pattern against lines and returns the named values for each line that matches. */
export function runParser(pattern: string, lines: string[]): (Record<string, string> | null)[] {
  let re: RegExp;
  try {
    re = new RegExp(pattern);
  } catch {
    return lines.map(() => null);
  }
  return lines.map((l) => {
    const m = re.exec(l.trim());
    return m ? { ...(m.groups ?? {}) } : null;
  });
}
