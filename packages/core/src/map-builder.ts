/**
 * Map builder: turns a short description ("big snowy island with lots of rivers") into the official RCE world
 * generation boot commands. Rule-based, browser-safe, no cost per use.
 *
 * Boot commands shape the land. Monuments are ticked in the host panel instead (higher chance, not guaranteed).
 */
import { WORLD_SIZES, defaultGen, type GenValues } from "./tools";

export interface BuiltMap {
  gen: GenValues;
  /** World size if the prompt named one, like "4k" or "3500". */
  size: number | null;
  /** What was understood, in plain words, in the order applied. */
  understood: string[];
}

/**
 * Monuments exactly as G-Portal names them (Map settings: Land Monuments and Offshore Monuments, checked against
 * koba's panel 2026-12-08). Selected ones "attempt" to spawn: not guaranteed, and G-Portal says fewer selections
 * improve the chance of getting the ones you want. Per the RCE docs, Junkyard doesn't spawn even if selected.
 */
export const MONUMENT_GROUPS: { id: string; label: string; offshore?: boolean; items: string[] }[] = [
  {
    id: "major",
    label: "Major",
    items: ["Launch Site", "Airfield", "Military Tunnel", "Power Plant", "Train Yard", "Water Treatment Plant", "Satellite Dish", "Dome", "Arctic Research Base", "Radtown", "Junkyard", "Large Harbour", "Small Harbour", "Abandoned Military Base A", "Abandoned Military Base B", "Abandoned Military Base C", "Abandoned Military Base D"],
  },
  {
    id: "small",
    label: "Small",
    items: ["Outpost", "Bandit Camp", "Lighthouse", "Sewer", "Oxum's Gas Station", "Abandoned Supermarket", "Mining Outpost", "Fishing Village A (Large)", "Fishing Village B", "Fishing Village C", "Ranch", "Large Barn", "HQM Quarry", "Stone Quarry", "Sulfur Quarry"],
  },
  {
    id: "caves",
    label: "Caves",
    items: ["Cave Large Hard", "Cave Large Medium", "Cave Large Sewers Hard", "Cave Medium Easy", "Cave Medium Medium", "Cave Medium Hard", "Cave Small Easy", "Cave Small Medium", "Cave Small Hard"],
  },
  {
    id: "water",
    label: "Lakes, wells, canyons and oases",
    items: ["Ice Lake 1", "Ice Lake 2", "Ice Lake 3", "Ice Lake 4", "Lake A", "Lake B", "Lake C", "Water Well A", "Water Well B", "Water Well C", "Water Well D", "Water Well E", "Canyon A", "Canyon B", "Canyon C", "Oasis A", "Oasis B", "Oasis C"],
  },
  { id: "bunkers", label: "Bunkers", items: ["Entrance Bunker A", "Entrance Bunker B", "Entrance Bunker C", "Entrance Bunker D"] },
  { id: "offshore", label: "Offshore", offshore: true, items: ["Large Oil Rig", "Oil Rig", "Underwater Lab", "Cargo Ship (Transport)", "Cargo Ship (Military)"] },
];

export const LAND_MONUMENTS = MONUMENT_GROUPS.filter((g) => !g.offshore).flatMap((g) => g.items);
export const OFFSHORE_MONUMENTS = MONUMENT_GROUPS.filter((g) => g.offshore).flatMap((g) => g.items);
/** Listed by G-Portal but, per the RCE docs, they don't spawn even if selected. */
export const NEVER_SPAWNS = ["Junkyard"];

export const BUILDER_EXAMPLES = [
  "Big snowy island with lots of rivers and mountains",
  "Flat desert for PvP, no roads",
  "Small green island with lakes",
  "Even biomes, hilly, rocky coast",
  "Tundra and snow archipelago, flooded coast",
];

type Biome = "arid" | "temperate" | "tundra" | "artic";
const BIOME_WORDS: Record<Biome, RegExp> = {
  artic: /\b(snow\w*|frozen|freez\w*|arctic|artic|ice|icy|winter|cold)\b/g,
  arid: /\b(desert\w*|sand\w*|arid|hot|dunes?)\b/g,
  temperate: /\b(green|forest\w*|temperate|grass\w*|woods?|woodland|jungle|lush)\b/g,
  tundra: /\b(tundra|taiga|pines?|autumn)\b/g,
};
const BIOME_NAMES: Record<Biome, string> = { artic: "snow", arid: "desert", temperate: "temperate", tundra: "tundra" };
const STRONG = /\b(mostly|very|lots of|loads of|all|full|huge|heavy|extra|super)\s+$/;

function negated(text: string, index: number) {
  return /\b(no|without|zero|not|less)\s+(\w+\s+)?$/.test(text.slice(Math.max(0, index - 20), index));
}

const round = (v: number, step: number) => Math.round(v / step) * step;

/** Reads the prompt and returns the settings, starting from the game's defaults. */
export function buildFromPrompt(prompt: string): BuiltMap {
  const text = ` ${prompt.toLowerCase().replace(/[^a-z0-9.\s-]/g, " ").replace(/\s+/g, " ")} `;
  const gen = defaultGen();
  const P = gen.params;
  const N = gen.noise;
  const understood: string[] = [];
  const has = (re: RegExp) => re.test(text);
  const not = (re: RegExp) => new RegExp(`\\b(no|without|zero)\\s+(\\w+\\s+)?${re.source}`).test(text);

  // Size: "4k", "4.5k", "3500".
  let size: number | null = null;
  const k = /\b(\d(?:\.\d)?)\s?k\b/.exec(text);
  const m = /\b([1-4][05]00)\b/.exec(text);
  const want = k ? Math.round(Number(k[1]) * 1000) : m ? Number(m[1]) : null;
  if (want && WORLD_SIZES.includes(want)) {
    size = want;
    understood.push(`${want / 1000}k map`);
  }

  // Biomes: each mention adds weight, "mostly"/"lots of" adds more, "no snow" removes it.
  const weight: Record<Biome, number> = { artic: 0, arid: 0, temperate: 0, tundra: 0 };
  const banned = new Set<Biome>();
  let mentioned = false;
  for (const b of Object.keys(BIOME_WORDS) as Biome[]) {
    for (const hit of text.matchAll(BIOME_WORDS[b])) {
      if (negated(text, hit.index!)) {
        banned.add(b);
        continue;
      }
      mentioned = true;
      weight[b] += STRONG.test(text.slice(0, hit.index!)) ? 3 : 1.6;
    }
  }
  if (has(/\b(even|equal|balanced|mixed|every) biomes?\b|\ball biomes\b/)) {
    mentioned = true;
    for (const b of Object.keys(weight) as Biome[]) weight[b] = 1;
  }
  if (mentioned || banned.size) {
    // Mentioned biomes lead; the others keep a little of their default share; banned ones get none.
    const w = (Object.keys(weight) as Biome[]).map((b) => {
      const def = P[`biome.percentage_${b}`] ?? 0.25;
      return [b, banned.has(b) ? 0 : mentioned ? weight[b] || def * 0.4 : def] as const;
    });
    const total = w.reduce((s, [, v]) => s + v, 0) || 1;
    const shares = w.map(([b, v]) => [b, round(v / total, 0.05)] as [Biome, number]);
    // Make the 0.05 steps add up to exactly 1 by nudging the biggest share.
    const diff = round(1 - shares.reduce((s, [, v]) => s + v, 0), 0.05);
    shares.sort((a, b) => b[1] - a[1])[0]![1] = round(shares[0]![1] + diff, 0.05);
    for (const [b, v] of shares) P[`biome.percentage_${b}`] = Math.max(0, Math.round(v * 100) / 100);
    understood.push(
      `Biomes: ${shares
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([b, v]) => `${Math.round(v * 100)}% ${BIOME_NAMES[b]}`)
        .join(", ")}`,
    );
  }

  // Rivers and lakes.
  if (not(/rivers?/) || has(/\b(dry|no water)\b/)) {
    P["river.enable_river"] = 0;
    understood.push("No rivers");
  } else if (has(/\brivers?\b/)) {
    understood.push("Rivers on");
  }
  if (has(/\blakes?\b/) && !not(/lakes?/)) {
    N["terrain.noise_base_lake"] = { oct: 6, freq: 0.7, amp: has(/\b(lots of|many|loads of)\s+lakes\b/) ? 0.8 : 0.55, offset: -0.05 };
    understood.push("More lakes");
  }

  // Roads.
  if (not(/roads?/) || has(/\b(wild|wilderness|untouched|natural)\b/)) {
    P["road.enable_road"] = 0;
    understood.push("No roads");
  }

  // Height: mountains, hills or flat.
  if (has(/\b(flat|plains?|open|pvp|low)\b/) && !has(/\bmountain/)) {
    P["terrain.elevation_hill"] = 0.15;
    P["terrain.elevation_mountain"] = 0;
    P["terrain.elevation_plain"] = 0.02;
    understood.push("Flat and open");
  } else if (has(/\b(mountain\w*|peaks?|ridges?|alpine|highlands?)\b/) && !not(/mountains?/)) {
    const big = has(/\b(huge|giant|massive|lots of|tall|big|high)\s+(\w+\s+)?mountain/) || has(/\b(very|super)\s+mountainous\b/);
    P["terrain.elevation_mountain"] = big ? 1.5 : 1.1;
    P["terrain.elevation_hill"] = 0.8;
    understood.push(big ? "Huge mountains" : "Mountains");
  } else if (has(/\b(hilly|hills|rolling)\b/)) {
    P["terrain.elevation_hill"] = 0.95;
    understood.push("Hilly");
  }

  // Island size and shape.
  if (has(/\b(archipelago|islands|many islands|island chain)\b/)) {
    N["terrain.noise_base_shape"] = { oct: 6, freq: 0.9, amp: 0.9, offset: 0 };
    N["terrain.noise_base_land"] = { oct: 6, freq: 1.4, amp: 4, offset: -0.6 };
    understood.push("Many islands");
  } else if (has(/\b(small|tiny|little)\s+(\w+\s+)?(island|map|land)\b/)) {
    P["terrain.border_falloff"] = 1300;
    gen.oceanLevel = Math.max(gen.oceanLevel, 40);
    understood.push("Smaller island");
  } else if (has(/\b(big|huge|large|massive|giant)\s+(\w+\s+)?(island|landmass|land)\b|\bcontinent\b/)) {
    P["terrain.border_falloff"] = 350;
    N["terrain.noise_base_land"] = { oct: 6, freq: 1, amp: 4, offset: -0.2 };
    understood.push("Bigger landmass");
  }
  if (has(/\b(flooded|high sea|high tide|rising sea|swamp\w*)\b/)) {
    gen.oceanLevel = 120;
    understood.push("Flooded coast");
  }

  // Cliffs and rocks.
  if (not(/(cliffs?|rocks?)/)) {
    P["decor.place_cliffs"] = 0;
    P["decor.place_rock_formations"] = 0;
    understood.push("No cliffs or rock formations");
  } else if (has(/\b(rocky|cliffs?|craggy|rugged)\b/)) {
    P["decor.rock_formation_large_density"] = 120;
    P["decor.jutting_cliff_distance"] = 35;
    understood.push("Rocky, more cliffs");
  }

  if (!understood.length) understood.push("Nothing to change: try words like snowy, desert, mountains, flat, rivers, no roads or small island");
  return { gen, size, understood };
}

/**
 * G-Portal's map presets for 4.5k servers, as listed in koba's panel (Map preset tab, 2026-12-08). Each is named
 * size-seed, like "4500-11412". KOBA's preview of the seed is its own drawing, so it won't look like G-Portal's picture.
 */
export const GPORTAL_PRESETS = { size: 4500, seeds: [11412, 11442, 11491, 11505, 11541, 11543, 11585, 11627, 11629, 11660] } as const;
