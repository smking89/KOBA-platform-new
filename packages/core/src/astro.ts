/**
 * KOBA Astro on the central KOBA account: daily check-ins, KOBA Points, free spins on the wheel, and the card looks
 * (card frames, name colours, avatar rings, card backgrounds) a player wins and wears. The same rules and the same
 * looks as the KOBA Rivals app, kept in one place so the KOBA app, the site and Rivals all show the same progress.
 *
 * Everything here is earned by checking in, never bought: spins can't be bought and KOBA Points have no cash value.
 * KOBA coins are never used here (they only pay for KOBA ads and boosts). The optional Astro pass ($5.95/month, paid
 * with real money through Stripe, see astro-pass.ts) adds a boost pack on top: double check-in points, one extra free
 * spin each week, three pass-only looks and an Astro badge. Every other look stays free to win. Creator-made Astro cosmetics, which are
 * sold for real money through Stripe, are a separate catalogue and are not part of the wheel.
 */
import { randomInt } from "node:crypto";
import { prisma } from "./db";
import { UserError } from "./errors";

// ── Card looks ──

/**
 * decoration = an animated piece that sits over the avatar (flames, orbiting diamonds, a crown), effect = an animation
 * that plays over the whole card (snow, embers, stars), in the style of Discord Nitro's avatar decorations and profile
 * effects. All of it is KOBA's own art, drawn in code by each app.
 */
export type LookKind = "frame" | "name" | "ring" | "background" | "decoration" | "effect";
/** How an animated look moves. Apps that don't know an fx still draw the look's colours. */
export type LookFx =
  | "flow" | "spin" | "pulse" | "shimmer" | "rainbow" | "fire" | "drift"
  | "crystals" | "flame" | "ice" | "vines" | "wave" | "airdrop" | "neonk" | "crown" | "halo"
  | "radiation" | "embers" | "snow" | "fireflies" | "bubbles" | "smoke" | "sparks" | "stars" | "confetti" | "comets";
export type Look = {
  id: string;
  kind: LookKind;
  name: string;
  colors: string[];
  /** Only worn while the Astro pass is on. */
  pass?: boolean;
  /** Animated looks: how it moves. */
  fx?: LookFx;
  /** Not on the wheel: unlocked for keeps by reaching a check-in streak of this many days. */
  streak?: number;
  /** Not on the wheel's look pocket: unlocked for keeps by landing the 250-point jackpot. */
  jackpot?: boolean;
  /** The themed bundle it belongs to (see LOOK_SETS): a decoration, an effect and a background that go together. */
  set?: LookSet;
};
export type LookSet = "radtown" | "forge" | "frost" | "jungle" | "tide" | "airdrop" | "neon" | "astro" | "jackpot";
/** Themed bundles, shown together in the apps. */
export const LOOK_SETS: { id: LookSet; name: string; blurb: string }[] = [
  { id: "radtown", name: "Radtown", blurb: "Glowing rad crystals and radiation sparks." },
  { id: "forge", name: "Forge", blurb: "Molten flames and rising embers." },
  { id: "frost", name: "Frostwipe", blurb: "Ice shards and snowfall." },
  { id: "jungle", name: "Overgrowth", blurb: "Jungle vines, flowers and fireflies." },
  { id: "tide", name: "Tidecall", blurb: "A curling wave and rising bubbles." },
  { id: "airdrop", name: "Airdrop", blurb: "A supply crate parachuting in, trailing red smoke." },
  { id: "neon", name: "Neon K", blurb: "An electric KOBA diamond and crackling sparks." },
  { id: "astro", name: "Astro Nebula", blurb: "Astro pass: a planet halo and shooting stars." },
  { id: "jackpot", name: "Jackpot", blurb: "Crown at a 30-day streak, confetti from the 250-point jackpot." },
];
export const LOOK_KINDS: LookKind[] = ["frame", "name", "ring", "background", "decoration", "effect"];

/** Every card look (the same ids as KOBA Rivals, so owned looks match across apps). */
export const LOOKS: Look[] = [
  { id: "frame-gold", kind: "frame", name: "Gold frame", colors: ["#fff3a6", "#ffc531", "#e98b00"] },
  { id: "frame-crimson", kind: "frame", name: "Crimson frame", colors: ["#ff8a7e", "#f80801", "#8a0300"] },
  { id: "frame-ice", kind: "frame", name: "Ice frame", colors: ["#e8fbff", "#7fd8ff", "#2b8cff"] },
  { id: "frame-emerald", kind: "frame", name: "Emerald frame", colors: ["#c8ffd9", "#2fd27a", "#0c7a3e"] },
  { id: "frame-violet", kind: "frame", name: "Violet frame", colors: ["#f1d6ff", "#b65cff", "#5b1aa8"] },
  { id: "name-gold", kind: "name", name: "Gold name", colors: ["#ffc531"] },
  { id: "name-ice", kind: "name", name: "Ice name", colors: ["#8fe3ff"] },
  { id: "name-crimson", kind: "name", name: "Crimson name", colors: ["#ff5a4e"] },
  { id: "name-mint", kind: "name", name: "Mint name", colors: ["#6ff0b0"] },
  { id: "name-violet", kind: "name", name: "Violet name", colors: ["#d29bff"] },
  { id: "ring-gold", kind: "ring", name: "Gold ring", colors: ["#fff3a6", "#ffc531", "#e98b00"] },
  { id: "ring-fire", kind: "ring", name: "Fire ring", colors: ["#ffd36b", "#ff6a00", "#f80801"] },
  { id: "ring-ice", kind: "ring", name: "Ice ring", colors: ["#e8fbff", "#7fd8ff", "#2b8cff"] },
  { id: "ring-toxic", kind: "ring", name: "Toxic ring", colors: ["#efffa3", "#8fe33a", "#1f8a3a"] },
  { id: "bg-ember", kind: "background", name: "Ember card", colors: ["#7a1a12", "#2a0b16"] },
  { id: "bg-aurora", kind: "background", name: "Aurora card", colors: ["#0f6b6b", "#16205e"] },
  { id: "bg-royal", kind: "background", name: "Royal card", colors: ["#4b1f8f", "#141a52"] },
  { id: "bg-midnight", kind: "background", name: "Midnight card", colors: ["#1a1f3a", "#05070f"] },
  // Animated looks (2026-12-18), Nitro-style: themed bundles (an avatar decoration that spills past the avatar, a card
  // effect and a card background), animated names, rings and frames. Won on the wheel unless they say streak or jackpot.
  { id: "frame-flow", kind: "frame", name: "Flowing KOBA frame", colors: ["#f80801", "#ffc531", "#2b8cff", "#f80801"], fx: "flow" },
  { id: "ring-spin", kind: "ring", name: "KOBA spin ring", colors: ["#f80801", "#ffc531", "#16205e", "#f80801"], fx: "spin" },
  { id: "ring-neon", kind: "ring", name: "Neon pulse ring", colors: ["#8fe3ff", "#b65cff"], fx: "pulse" },
  { id: "name-shimmer", kind: "name", name: "Gold shimmer", colors: ["#ffc531", "#fff6d0"], fx: "shimmer" },
  { id: "name-rainbow", kind: "name", name: "Rainbow name", colors: ["#ff5a4e", "#ffc531", "#6ff0b0", "#8fe3ff", "#d29bff"], fx: "rainbow" },
  { id: "name-fire", kind: "name", name: "Fire name", colors: ["#fff3a6", "#ffc531", "#ff6a00", "#f80801"], fx: "fire", streak: 14 },
  { id: "bg-diamonds", kind: "background", name: "Drifting diamonds", colors: ["#16285f", "#0a1230"], fx: "drift" },
  // Radtown
  { id: "deco-radtown", kind: "decoration", name: "Rad crystals", colors: ["#eaffb0", "#9dff3a", "#2fae2a", "#0f4a14"], fx: "crystals", set: "radtown" },
  { id: "fx-radtown", kind: "effect", name: "Radiation", colors: ["#d8ff7a", "#9dff3a", "#3bd13b"], fx: "radiation", set: "radtown" },
  { id: "bg-radtown", kind: "background", name: "Radtown card", colors: ["#2b4a0e", "#0f1f0a", "#060d05"], set: "radtown" },
  // Forge
  { id: "deco-forge", kind: "decoration", name: "Forge flames", colors: ["#fff3a6", "#ffc531", "#ff6a00", "#f80801"], fx: "flame", set: "forge" },
  { id: "fx-forge", kind: "effect", name: "Embers", colors: ["#ffd36b", "#ff6a00", "#f80801"], fx: "embers", set: "forge" },
  { id: "bg-forge", kind: "background", name: "Forge card", colors: ["#7a1a12", "#3a0a0a", "#140406"], set: "forge" },
  // Frostwipe
  { id: "deco-frost", kind: "decoration", name: "Ice shards", colors: ["#ffffff", "#cff4ff", "#7fd8ff", "#2b8cff"], fx: "ice", set: "frost" },
  { id: "fx-frost", kind: "effect", name: "Snowfall", colors: ["#ffffff", "#cfefff"], fx: "snow", set: "frost" },
  { id: "bg-frost", kind: "background", name: "Frostwipe card", colors: ["#1d5a8a", "#0d2650", "#061430"], set: "frost" },
  // Overgrowth
  { id: "deco-vines", kind: "decoration", name: "Jungle vines", colors: ["#c8ff8a", "#5fcf4a", "#2a8a3a", "#ff5a8a"], fx: "vines", set: "jungle" },
  { id: "fx-jungle", kind: "effect", name: "Fireflies", colors: ["#fffbb0", "#e8ff6a", "#9dff3a"], fx: "fireflies", set: "jungle" },
  { id: "bg-jungle", kind: "background", name: "Overgrowth card", colors: ["#1f5a3a", "#0d2e22", "#05140f"], set: "jungle" },
  // Tidecall
  { id: "deco-wave", kind: "decoration", name: "Tidal wave", colors: ["#ffffff", "#9ff0ff", "#2bb8e8", "#0c5aa8"], fx: "wave", set: "tide" },
  { id: "fx-tide", kind: "effect", name: "Bubbles", colors: ["#ffffff", "#9ff0ff", "#2bb8e8"], fx: "bubbles", set: "tide" },
  { id: "bg-tide", kind: "background", name: "Tidecall card", colors: ["#0c6a8a", "#0a2f5e", "#051630"], set: "tide" },
  // Airdrop
  { id: "deco-airdrop", kind: "decoration", name: "Airdrop crate", colors: ["#ffffff", "#c8a26a", "#6b4a26", "#f80801"], fx: "airdrop", set: "airdrop" },
  { id: "fx-airdrop", kind: "effect", name: "Red smoke", colors: ["#ff8a7e", "#f80801", "#8a0300"], fx: "smoke", set: "airdrop" },
  { id: "bg-airdrop", kind: "background", name: "Airdrop card", colors: ["#5a5f6b", "#2a2e38", "#121419"], set: "airdrop" },
  // Neon K
  { id: "deco-neonk", kind: "decoration", name: "Neon K diamond", colors: ["#ffffff", "#ff3b5c", "#f80801", "#8fe3ff"], fx: "neonk", set: "neon" },
  { id: "fx-neon", kind: "effect", name: "Electric sparks", colors: ["#ffffff", "#8fe3ff", "#ff3b5c"], fx: "sparks", set: "neon" },
  { id: "bg-neon", kind: "background", name: "Neon K card", colors: ["#2a0a2e", "#120a2e", "#05050f"], set: "neon" },
  // Jackpot (not on the wheel's look pocket)
  { id: "deco-crown", kind: "decoration", name: "Streak crown", colors: ["#fff3a6", "#ffc531", "#e98b00", "#f80801"], fx: "crown", streak: 30, set: "jackpot" },
  { id: "fx-confetti", kind: "effect", name: "Jackpot confetti", colors: ["#ffc531", "#f80801", "#8fe3ff", "#6ff0b0", "#b65cff"], fx: "confetti", jackpot: true, set: "jackpot" },
  { id: "fx-stars", kind: "effect", name: "Starfield", colors: ["#ffffff", "#fff3a6", "#8fe3ff"], fx: "stars", streak: 7 },
];
/** Astro pass looks: worn while the pass is on, never on the wheel, never owned for keeps. */
export const PASS_LOOKS: Look[] = [
  { id: "frame-astro", kind: "frame", name: "Astro frame", colors: ["#fff4cc", "#ffc531", "#f80801", "#5b1aa8"], pass: true, fx: "flow" },
  { id: "ring-astro", kind: "ring", name: "Astro ring", colors: ["#ffffff", "#8fe3ff", "#b65cff", "#ffc531"], pass: true, fx: "spin" },
  { id: "bg-astro", kind: "background", name: "Astro nebula card", colors: ["#3a0f6b", "#0f1f6b", "#050d22"], pass: true, set: "astro" },
  { id: "deco-astro", kind: "decoration", name: "Astro halo", colors: ["#ffffff", "#8fe3ff", "#b65cff", "#ffc531"], pass: true, fx: "halo", set: "astro" },
  { id: "fx-comets", kind: "effect", name: "Shooting stars", colors: ["#ffffff", "#8fe3ff", "#b65cff"], pass: true, fx: "comets", set: "astro" },
];
export const ALL_LOOKS: Look[] = [...LOOKS, ...PASS_LOOKS];
const LOOK_BY_ID = new Map(ALL_LOOKS.map((l) => [l.id, l]));
const EARNABLE = new Set(LOOKS.map((l) => l.id));
/** The looks the wheel's "Card look" pocket can give (streak and jackpot looks are unlocked another way). */
export const WHEEL_LOOKS = LOOKS.filter((l) => !l.streak && !l.jackpot);
/** The jackpot pocket's points: landing it also unlocks the jackpot looks. */
export const JACKPOT_POINTS = 250;

// ── The wheel ──

export type AstroPrize = { type: "points"; amount: number } | { type: "boost" } | { type: "shield" } | { type: "look" };
export type PrizeIcon = "coin" | "boost" | "look" | "star" | "shield" | "gem";

/** Clockwise from the top. Weights add up to 100, so each weight is that pocket's chance in percent (shown in the apps). */
export const WHEEL: { prize: AstroPrize; label: string; weight: number; icon: PrizeIcon }[] = [
  { prize: { type: "points", amount: 25 }, label: "25 points", weight: 20, icon: "coin" },
  { prize: { type: "boost" }, label: "Profile boost", weight: 12, icon: "boost" },
  { prize: { type: "points", amount: 50 }, label: "50 points", weight: 18, icon: "coin" },
  { prize: { type: "look" }, label: "Card look", weight: 10, icon: "look" },
  { prize: { type: "points", amount: 100 }, label: "100 points", weight: 10, icon: "star" },
  { prize: { type: "shield" }, label: "Streak shield", weight: 6, icon: "shield" },
  { prize: { type: "points", amount: 25 }, label: "25 points", weight: 20, icon: "coin" },
  { prize: { type: "points", amount: 250 }, label: "250 points", weight: 4, icon: "gem" },
];

export const BOOST_MS = 60 * 60_000;
const ALL_LOOKS_OWNED_POINTS = 150;
const MILESTONE_POINTS: Record<number, number> = { 3: 50, 7: 150, 14: 300, 30: 1000 };
const WEEK_DAY_POINTS = [10, 15, 20, 25, 30, 40, 50];

// ── Streaks (days counted in the player's own time zone) ──

export const MILESTONES = [3, 7, 14, 30] as const;
export type AstroMilestone = (typeof MILESTONES)[number];
export type Streak = { current: number; longest: number; lastDay: string; tz?: string; lastAt?: number; graceUsed?: boolean; milestones: Partial<Record<AstroMilestone, number>> };
/** Two counted check-ins are always this far apart, whatever time zones are sent. */
export const MIN_GAP_MS = 6 * 3_600_000;

export function cleanTz(tz: unknown): string | undefined {
  const name = String(tz ?? "").trim();
  if (!name || name.length > 64) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    return undefined;
  }
}

export const localDay = (ms: number, tz = "UTC") => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const lastLocalDay = (s: Streak, tz: string) => (s.tz === tz || !s.lastAt ? s.lastDay : localDay(s.lastAt, tz));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** How missed days get covered: the grace day first (once per streak), then streak shields. null = they can't. */
function cover(s: Streak, gap: number, shields: number) {
  const missed = Math.max(0, gap - 1);
  if (!missed) return { grace: false, shields: 0 };
  const grace = !s.graceUsed;
  const need = missed - (grace ? 1 : 0);
  return need <= shields ? { grace, shields: need } : null;
}

export function streakView(s: Streak | null | undefined, now: number, tzIn?: unknown, shields = 0) {
  if (!s) return { current: 0, longest: 0, checkedInToday: false, usingGraceToday: false, shieldsNeededToday: 0, graceAvailable: true, nextMilestone: MILESTONES[0] as number | null, milestones: {} };
  const tz = cleanTz(tzIn) ?? s.tz ?? "UTC";
  const gap = daysBetween(lastLocalDay(s, tz), localDay(now, tz));
  const saved = gap <= 1 ? { grace: false, shields: 0 } : cover(s, gap, shields);
  const current = saved ? s.current : 0;
  return {
    current,
    longest: s.longest,
    checkedInToday: gap <= 0,
    usingGraceToday: Boolean(saved?.grace),
    shieldsNeededToday: saved?.shields ?? 0,
    graceAvailable: !s.graceUsed,
    nextMilestone: (MILESTONES.find((m) => m > current) ?? null) as number | null,
    milestones: s.milestones,
  };
}

export function checkInStreak(s: Streak | null | undefined, now: number, tzIn?: unknown, shields = 0) {
  const tz = cleanTz(tzIn) ?? s?.tz ?? "UTC";
  const today = localDay(now, tz);
  if (!s) return { streak: { current: 1, longest: 1, lastDay: today, tz, lastAt: now, milestones: {} } as Streak, counted: true, reached: null as AstroMilestone | null, usedGrace: false, usedShields: 0 };
  const gap = daysBetween(lastLocalDay(s, tz), today);
  if (gap <= 0 || (s.lastAt && now - s.lastAt < MIN_GAP_MS)) return { streak: s, counted: false, reached: null as AstroMilestone | null, usedGrace: false, usedShields: 0 };
  const saved = gap === 1 ? null : cover(s, gap, shields);
  let next: Streak;
  if (gap === 1) next = { ...s, current: s.current + 1, lastDay: today, tz, lastAt: now };
  else if (saved) next = { ...s, current: s.current + 1, lastDay: today, tz, lastAt: now, graceUsed: s.graceUsed || saved.grace };
  else next = { ...s, current: 1, lastDay: today, tz, lastAt: now, graceUsed: false };
  next.longest = Math.max(next.longest, next.current);
  let reached: AstroMilestone | null = null;
  for (const m of MILESTONES) {
    if (next.current >= m && !next.milestones[m]) {
      next.milestones = { ...next.milestones, [m]: now };
      reached = m;
    }
  }
  return { streak: next, counted: true, reached, usedGrace: Boolean(saved?.grace), usedShields: saved?.shields ?? 0 };
}

// ── A player's Astro state ──

export type AstroState = {
  points: number;
  lifetime: number;
  spins: number;
  boosts: number;
  shields: number;
  boostUntil: number | null;
  owned: string[];
  equipped: Partial<Record<LookKind, string>>;
  history: { at: number; label: string }[];
  streak: Streak | null;
  /** Other stores already moved in (for example "rivals"), so a move never counts twice. */
  merged: string[];
  /** Astro pass paid up to this time (ms), copied from the Stripe subscription by astro-pass.ts. null = no pass. */
  passUntil: number | null;
  /** The week (Monday's date, UTC) the pass's weekly free spin was last given. */
  passWeek: string | null;
  /** Creator cosmetics bought in the KOBA shop (ids of CreatorCosmetic rows), kept for good. */
  creator: string[];
  /** The creator cosmetic worn as the avatar decoration or card background (instead of a KOBA look of that kind). */
  creatorWorn: Partial<Record<CreatorKind, string>>;
};
/** Kinds of creator cosmetics: a picture over the avatar, or a picture behind the card. */
export type CreatorKind = "decoration" | "background";
export const CREATOR_KINDS: CreatorKind[] = ["decoration", "background"];
/** Where the apps load a creator cosmetic's picture from (public, only while it's live). */
export const creatorImageUrl = (id: string, env: Record<string, string | undefined> = process.env) => `${(env.WEB_URL || "https://beta.koba.games").replace(/\/+$/, "")}/api/cosmetics/${encodeURIComponent(id)}/image`;

export const emptyAstro = (): AstroState => ({ points: 0, lifetime: 0, spins: 0, boosts: 0, shields: 0, boostUntil: null, owned: [], equipped: {}, history: [], streak: null, merged: [], passUntil: null, passWeek: null, creator: [], creatorWorn: {} });

/** true while the Astro pass is paid up. */
export const passActive = (a: Pick<AstroState, "passUntil">, now: number) => (a.passUntil ?? 0) > now;

/** Monday of this week (UTC), as YYYY-MM-DD: one pass spin per week. */
export function passWeekOf(now: number) {
  const d = new Date(now);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10);
}

/** Tidies stored state: unknown looks dropped, equipped only what's owned and of the right kind. */
export function cleanAstro(raw: Partial<AstroState>): AstroState {
  const int = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
  const owned = Array.isArray(raw.owned) ? [...new Set(raw.owned.filter((id) => EARNABLE.has(id)))] : [];
  const equipped: AstroState["equipped"] = {};
  // Pass looks stay equipped when the pass runs out (they just stop showing), so they come back when it's renewed.
  for (const [kind, id] of Object.entries(raw.equipped ?? {})) if (id && (owned.includes(id) || LOOK_BY_ID.get(id)?.pass) && LOOK_BY_ID.get(id)?.kind === kind) equipped[kind as LookKind] = id;
  const points = int(raw.points);
  const creator = Array.isArray(raw.creator) ? [...new Set(raw.creator.filter((id): id is string => typeof id === "string" && id.length <= 64))].slice(0, 500) : [];
  return {
    points,
    lifetime: Math.max(points, int(raw.lifetime)),
    spins: int(raw.spins),
    boosts: int(raw.boosts),
    shields: int(raw.shields),
    boostUntil: raw.boostUntil ? Number(raw.boostUntil) : null,
    owned,
    equipped,
    history: Array.isArray(raw.history) ? raw.history.slice(0, 10) : [],
    streak: raw.streak && typeof raw.streak === "object" ? raw.streak : null,
    merged: Array.isArray(raw.merged) ? raw.merged.filter((x) => typeof x === "string").slice(0, 10) : [],
    passUntil: raw.passUntil ? Number(raw.passUntil) || null : null,
    passWeek: typeof raw.passWeek === "string" ? raw.passWeek.slice(0, 10) : null,
    creator,
    creatorWorn: Object.fromEntries(CREATOR_KINDS.map((k) => [k, raw.creatorWorn?.[k]]).filter(([, id]) => typeof id === "string" && creator.includes(id))),
  };
}

/**
 * Moves another app's own Astro progress (KOBA Rivals before it used the central account) into this account, once
 * per source: points, spins, boosts and shields add up, owned looks join, worn looks fill empty slots, and the
 * stronger streak stays. Returns false when that source was already moved.
 */
export function mergeAstro(a: AstroState, source: string, other: Partial<AstroState>, now: number) {
  const key = source.slice(0, 20);
  if (a.merged.includes(key)) return false;
  const o = cleanAstro(other);
  a.points += o.points;
  a.lifetime += o.lifetime;
  a.spins += o.spins;
  a.boosts += o.boosts;
  a.shields += o.shields;
  a.boostUntil = Math.max(a.boostUntil ?? 0, o.boostUntil ?? 0) || null;
  a.owned = [...new Set([...a.owned, ...o.owned])];
  for (const k of LOOK_KINDS) if (!a.equipped[k] && o.equipped[k] && !LOOK_BY_ID.get(o.equipped[k]!)?.pass) a.equipped[k] = o.equipped[k];
  if (o.streak && (!a.streak || (o.streak.lastAt ?? 0) > (a.streak.lastAt ?? 0) || o.streak.current > a.streak.current)) {
    a.streak = { ...o.streak, longest: Math.max(o.streak.longest, a.streak?.longest ?? 0), milestones: { ...(a.streak?.milestones ?? {}), ...o.streak.milestones } };
  }
  a.merged.push(key);
  remember(a, `Moved your ${source === "rivals" ? "KOBA Rivals" : source} progress here`, now);
  return true;
}

/** Card looks for many accounts at once (for decks and lists in other apps). */
export async function astroCards(accountIds: string[]) {
  const ids = [...new Set(accountIds.filter((x) => typeof x === "string" && x.length <= 64))].slice(0, 200);
  if (!ids.length) return {};
  const rows = await prisma.astroProfile.findMany({ where: { accountId: { in: ids } } });
  const now = Date.now();
  const out: Record<string, { card: ReturnType<typeof cardLook>; boosted: boolean; streak: number }> = {};
  for (const r of rows) {
    const a = fromRow(r);
    out[r.accountId] = { card: cardLook(a, now), boosted: (a.boostUntil ?? 0) > now, streak: streakView(a.streak, now, undefined, a.shields).current };
  }
  return out;
}

const addPoints = (a: AstroState, n: number) => {
  a.points += n;
  a.lifetime += n;
};
const remember = (a: AstroState, label: string, now: number) => void (a.history = [{ at: now, label }, ...a.history].slice(0, 10));

/** Points for day `day` of a streak: 10 up to 50 across the week, each full week worth 25% more (up to double). */
export function checkInPoints(day: number) {
  const d = Math.max(1, Math.floor(day));
  return Math.round((WEEK_DAY_POINTS[(d - 1) % 7] ?? 10) * Math.min(2, 1 + Math.floor((d - 1) / 7) * 0.25));
}
/** A free spin on every 7th day in a row, and on day 30. */
export const earnsSpin = (day: number) => day > 0 && (day % 7 === 0 || day === 30);

export function applyCheckIn(a: AstroState, now: number, tz?: unknown) {
  const r = checkInStreak(a.streak, now, tz, a.shields);
  if (!r.counted) return { counted: false, reached: null, usedGrace: false, usedShields: 0, reward: null };
  a.streak = r.streak;
  a.shields -= r.usedShields;
  const day = r.streak.current;
  // Astro pass: double points, and the first check-in of each week gives one extra free spin.
  const pass = passActive(a, now);
  const x = pass ? 2 : 1;
  const points = checkInPoints(day) * x;
  const bonus = (r.reached ? MILESTONE_POINTS[r.reached] ?? 0 : 0) * x;
  const spin = earnsSpin(day);
  const week = passWeekOf(now);
  const passSpin = pass && a.passWeek !== week;
  addPoints(a, points + bonus);
  if (spin) a.spins += 1;
  if (passSpin) {
    a.spins += 1;
    a.passWeek = week;
  }
  const unlocked = unlockStreakLooks(a, now);
  const spins = Number(spin) + Number(passSpin);
  remember(a, `Day ${day} check-in: ${points + bonus} points${pass ? " (pass x2)" : ""}${spins ? ` and ${spins === 1 ? "a free spin" : `${spins} free spins`}` : ""}`, now);
  return { counted: true, reached: r.reached, usedGrace: r.usedGrace, usedShields: r.usedShields, reward: { points, bonus, spin, passSpin, doubled: pass, unlocked } };
}

/** Streak looks are kept for good once the player's longest streak reaches their day. Returns the new ones. */
export function unlockStreakLooks(a: AstroState, now: number) {
  const best = Math.max(a.streak?.longest ?? 0, a.streak?.current ?? 0);
  const fresh = LOOKS.filter((l) => l.streak && best >= l.streak && !a.owned.includes(l.id));
  for (const l of fresh) {
    a.owned.push(l.id);
    remember(a, `Unlocked ${l.name} (${l.streak}-day streak)`, now);
  }
  return fresh;
}

function pickPocket(): number {
  let roll = randomInt(0, 100);
  for (const [i, p] of WHEEL.entries()) {
    if (roll < p.weight) return i;
    roll -= p.weight;
  }
  return 0;
}

export type Won = { type: AstroPrize["type"]; amount?: number; look?: Look; label: string };

export function applySpin(a: AstroState, now: number, pick: () => number = pickPocket, pickLook: (n: number) => number = (n) => randomInt(0, n)): { index: number; won: Won } {
  if (a.spins < 1) throw new UserError("no_spins", "No spins yet. Check in every day: every 7th day in a row gives a free spin.");
  a.spins -= 1;
  const index = Math.min(WHEEL.length - 1, Math.max(0, Math.floor(pick())));
  const pocket = WHEEL[index]!;
  let won: Won;
  if (pocket.prize.type === "points") {
    addPoints(a, pocket.prize.amount);
    // The jackpot also unlocks the jackpot looks (confetti you can wear), once.
    const bonus = pocket.prize.amount >= JACKPOT_POINTS ? LOOKS.find((l) => l.jackpot && !a.owned.includes(l.id)) : undefined;
    if (bonus) a.owned.push(bonus.id);
    won = { type: "points", amount: pocket.prize.amount, label: `${pocket.prize.amount} KOBA Points${bonus ? ` and ${bonus.name}` : ""}`, ...(bonus ? { look: bonus } : {}) };
  } else if (pocket.prize.type === "boost") {
    a.boosts += 1;
    won = { type: "boost", label: "A profile boost" };
  } else if (pocket.prize.type === "shield") {
    a.shields += 1;
    won = { type: "shield", label: "A streak shield" };
  } else {
    const left = WHEEL_LOOKS.filter((l) => !a.owned.includes(l.id));
    if (!left.length) {
      addPoints(a, ALL_LOOKS_OWNED_POINTS);
      won = { type: "points", amount: ALL_LOOKS_OWNED_POINTS, label: `${ALL_LOOKS_OWNED_POINTS} KOBA Points (you own every look)` };
    } else {
      const look = left[Math.min(left.length - 1, Math.max(0, pickLook(left.length)))]!;
      a.owned.push(look.id);
      won = { type: "look", look, label: look.name };
    }
  }
  remember(a, `Spin: ${won.label}`, now);
  return { index, won };
}

export function applyEquip(a: AstroState, kind: unknown, id: unknown, now = Date.now()) {
  const k = String(kind) as LookKind;
  if (!LOOK_KINDS.includes(k)) throw new UserError("kind", "Pick a look.");
  if (id === null || id === "" || id === undefined) return void delete a.equipped[k];
  const look = LOOK_BY_ID.get(String(id));
  if (!look || look.kind !== k) throw new UserError("look", "That look doesn't exist.");
  if (look.pass) {
    if (!passActive(a, now)) throw new UserError("look", "This look comes with the Astro pass.");
  } else if (!a.owned.includes(look.id)) throw new UserError("look", look.streak ? `Reach a ${look.streak}-day check-in streak to unlock this look.` : look.jackpot ? "Land the 250-point jackpot on the wheel to unlock this look." : "Win this look on the wheel first.");
  a.equipped[k] = look.id;
  if (k === "decoration" || k === "background") delete a.creatorWorn?.[k];
}

/** Wears a creator cosmetic you bought (or takes it off with id null). It replaces the KOBA look of the same kind. */
export function applyEquipCreator(a: AstroState, kind: unknown, id: unknown) {
  const k = String(kind) as CreatorKind;
  if (!CREATOR_KINDS.includes(k)) throw new UserError("kind", "Pick a look.");
  if (id === null || id === "" || id === undefined) return void delete a.creatorWorn[k];
  const cid = String(id);
  if (!a.creator.includes(cid)) throw new UserError("look", "Buy this look in the KOBA shop first.");
  a.creatorWorn[k] = cid;
  delete a.equipped[k];
}

export function applyBoost(a: AstroState, now: number) {
  if (a.boosts < 1) throw new UserError("no_boosts", "No boosts yet. Win one on the wheel.");
  a.boosts -= 1;
  a.boostUntil = Math.max(now, a.boostUntil ?? 0) + BOOST_MS;
}

/** The looks a player has on, as colours, for their card (anyone can see these). `astro` = the Astro pass badge. */
export function cardLook(a: Pick<AstroState, "equipped" | "owned"> & Partial<Pick<AstroState, "passUntil" | "creatorWorn">>, now = Date.now()) {
  const pass = passActive({ passUntil: a.passUntil ?? null }, now);
  const worn = (kind: LookKind) => {
    const look = LOOK_BY_ID.get(a.equipped[kind] ?? "");
    return look && look.kind === kind && (look.pass ? pass : a.owned.includes(look.id)) ? look : undefined;
  };
  const pick = (kind: LookKind) => worn(kind)?.colors;
  // fx: how each worn look moves (apps without animations ignore it and draw the colours, as before).
  const fx: Partial<Record<LookKind, LookFx>> = {};
  for (const k of LOOK_KINDS) {
    const f = worn(k)?.fx;
    if (f) fx[k] = f;
  }
  const nameLook = worn("name");
  const look = {
    frame: pick("frame"),
    name: nameLook?.colors[0],
    ...(nameLook?.fx ? { nameColors: nameLook.colors } : {}),
    ring: pick("ring"),
    background: pick("background"),
    decoration: pick("decoration"),
    effect: pick("effect"),
    ...(Object.keys(fx).length ? { fx } : {}),
    // Creator cosmetics: pictures (animated WebP) drawn over the avatar or behind the card.
    ...(a.creatorWorn?.decoration ? { decorationImage: creatorImageUrl(a.creatorWorn.decoration) } : {}),
    ...(a.creatorWorn?.background ? { backgroundImage: creatorImageUrl(a.creatorWorn.background) } : {}),
    ...(pass ? { astro: true as const } : {}),
  };
  return look.frame || look.name || look.ring || look.background || look.decoration || look.effect || look.decorationImage || look.backgroundImage || pass ? look : null;
}

/** What the apps show. */
export function astroView(a: AstroState, now: number, tz?: unknown) {
  const pass = passActive(a, now);
  return {
    points: a.points,
    lifetime: a.lifetime,
    spins: a.spins,
    boosts: a.boosts,
    shields: a.shields,
    boostUntil: a.boostUntil && a.boostUntil > now ? a.boostUntil : null,
    // With the pass on, its looks count as owned, so every app can wear them without knowing about the pass.
    owned: pass ? [...a.owned, ...PASS_LOOKS.map((l) => l.id)] : a.owned,
    equipped: Object.fromEntries(Object.entries(a.equipped).filter(([, id]) => pass || !LOOK_BY_ID.get(id ?? "")?.pass)),
    card: cardLook(a, now),
    history: a.history,
    /** Apps whose own progress already moved in here (for example "rivals"). */
    linkedApps: a.merged,
    streak: streakView(a.streak, now, tz, a.shields),
    looks: ALL_LOOKS,
    sets: LOOK_SETS,
    /** Creator cosmetics bought in the KOBA shop, and the ones worn. */
    creator: { owned: a.creator, worn: a.creatorWorn },
    pass: { active: pass, until: pass ? a.passUntil : null, weeklySpinClaimed: pass && a.passWeek === passWeekOf(now) },
    wheel: WHEEL.map((p) => ({ label: p.label, chance: p.weight, icon: p.icon })),
  };
}

// ── Storage: one row per KOBA account, changed with a version check so two apps can't overwrite each other ──

function fromRow(row: { state: unknown } | null): AstroState {
  return row ? cleanAstro(row.state as Partial<AstroState>) : emptyAstro();
}

export async function getAstro(accountId: string) {
  const row = await prisma.astroProfile.findUnique({ where: { accountId } });
  return fromRow(row);
}

/** Loads, changes and saves a player's Astro state. Retries when another app saved in between. */
export async function changeAstro<T>(accountId: string, change: (a: AstroState) => T): Promise<{ state: AstroState; result: T }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await prisma.astroProfile.findUnique({ where: { accountId } });
    const state = fromRow(row);
    const result = change(state);
    const data = { state: state as unknown as object };
    if (!row) {
      try {
        await prisma.astroProfile.create({ data: { accountId, ...data } });
        return { state, result };
      } catch {
        continue; // made by another app at the same moment: read it again
      }
    }
    const saved = await prisma.astroProfile.updateMany({ where: { accountId, version: row.version }, data: { ...data, version: { increment: 1 } } });
    if (saved.count === 1) return { state, result };
  }
  throw new UserError("busy", "Your Astro was busy updating. Try again.");
}

// ── Test tools (the same as KOBA Rivals' testing.ts), only for testers: KOBA staff and KOBA_TESTERS ──

/** Testers: KOBA staff (STAFF_USER_IDS) and the KOBA account ids or names in KOBA_TESTERS (comma-separated). */
export function isAstroTester(user: { id: string; username?: string | null }, env: Record<string, string | undefined> = process.env) {
  const list = (s?: string) => (s ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const ids = [...list(env.STAFF_USER_IDS), ...list(env.KOBA_TESTERS)];
  return ids.includes(user.id.toLowerCase()) || (!!user.username && list(env.KOBA_TESTERS).includes(user.username.toLowerCase()));
}

const amount = (v: unknown, fallback: number, max: number) => Math.max(1, Math.min(max, Math.round(Number(v) || fallback)));

/** One test tool. Callers check isAstroTester first. Returns a note for the app. */
export function applyTest(a: AstroState, tool: string, body: Record<string, unknown>, now: number): { note: string } {
  switch (tool) {
    case "points": { const k = amount(body.amount, 1000, 100_000); addPoints(a, k); return { note: `Added ${k} KOBA Points.` }; }
    case "spins": { const k = amount(body.amount, 5, 100); a.spins += k; return { note: `Added ${k} spins.` }; }
    case "boosts": { const k = amount(body.amount, 3, 100); a.boosts += k; return { note: `Added ${k} boosts.` }; }
    case "shields": { const k = amount(body.amount, 3, 100); a.shields += k; return { note: `Added ${k} streak shields.` }; }
    case "unlock-looks": a.owned = LOOKS.map((l) => l.id); return { note: "Every card look unlocked." };
    case "reset-rewards": {
      const keep = { streak: a.streak, merged: a.merged, creator: a.creator, creatorWorn: a.creatorWorn };
      Object.assign(a, emptyAstro(), keep);
      return { note: "Rewards reset to nothing." };
    }
    case "streak": {
      // Pretend the last check-in was yesterday on day `days`: the next check-in counts as day days + 1.
      const days = Math.max(0, Math.min(365, Math.round(Number(body.days) || 0)));
      if (!days) { a.streak = null; return { note: "Streak cleared. Your next check-in is day 1." }; }
      const tz = a.streak?.tz ?? cleanTz(body.tz) ?? "UTC";
      const milestones: Streak["milestones"] = {};
      for (const m of MILESTONES) if (days >= m) milestones[m] = now;
      a.streak = { current: days, longest: Math.max(days, a.streak?.longest ?? 0), lastDay: localDay(now - 86_400_000, tz), tz, lastAt: now - 86_400_000, milestones };
      return { note: `Streak set to ${days}. Check in now for day ${days + 1}.` };
    }
    case "recheckin": {
      const st = a.streak;
      if (!st) return { note: "No streak yet: just check in." };
      const tz = st.tz ?? "UTC";
      st.current = Math.max(0, st.current - (st.lastDay === localDay(now, tz) ? 1 : 0));
      st.lastDay = localDay(now - 86_400_000, tz);
      st.lastAt = now - 86_400_000;
      return { note: "Today's check-in can be claimed again." };
    }
    default:
      throw new UserError("tool", "Unknown test tool.");
  }
}
