/**
 * Map watermarks. Every KOBA map carries the KOBA mark in the same spot (bottom right), grey and
 * see-through so the map shows through it. Owners on a paid plan (Pro or Max) can use their own
 * mark instead and choose its transparency, size and position. Browser-safe.
 */
export const MARK_POSITIONS = ["bottom-right", "bottom-left", "top-right", "top-left", "center"] as const;
export type MarkPosition = (typeof MARK_POSITIONS)[number];
export const MARK_POSITION_LABELS: Record<MarkPosition, string> = {
  "bottom-right": "Bottom right",
  "bottom-left": "Bottom left",
  "top-right": "Top right",
  "top-left": "Top left",
  center: "Centre",
};

export type MarkStyle = { opacity: number; size: number; position: MarkPosition };
/** The KOBA mark: grey, about a third opaque, bottom right. */
export const KOBA_MARK: MarkStyle = { opacity: 0.35, size: 0.18, position: "bottom-right" };
export const MARK_LIMITS = { opacity: [0.1, 0.8], size: [0.06, 0.4] } as const;

export function cleanMark(v: { opacity?: unknown; size?: unknown; position?: unknown }): MarkStyle {
  const clamp = (n: unknown, [lo, hi]: readonly [number, number], d: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);
  return {
    opacity: clamp(v.opacity, MARK_LIMITS.opacity, KOBA_MARK.opacity),
    size: clamp(v.size, MARK_LIMITS.size, KOBA_MARK.size),
    position: MARK_POSITIONS.includes(v.position as MarkPosition) ? (v.position as MarkPosition) : KOBA_MARK.position,
  };
}

/** Where a mark w × h goes on a px-wide map. Always the same spot for the same settings. */
export function markBox(px: number, w: number, h: number, position: MarkPosition) {
  const m = Math.round(px * 0.025);
  const x = position.endsWith("left") ? m : position === "center" ? Math.round((px - w) / 2) : px - w - m;
  const y = position.startsWith("top") ? m : position === "center" ? Math.round((px - h) / 2) : px - h - m;
  return { x, y, w, h };
}

/** The official KOBA Discord (KOBA_OFFICIAL_GUILD_ID on the server). Set only in KOBA's own .env, so no one can claim it. */
export const isOfficialGuild = (guildId: string | null | undefined, env: Record<string, string | undefined> = process.env) =>
  Boolean(guildId && env.KOBA_OFFICIAL_GUILD_ID && guildId === env.KOBA_OFFICIAL_GUILD_ID);

type PlanFields = { id: string; plan: string; planStatus: string; planLifetime: boolean };

/** The plan a server really gets: the official KOBA server always has Max; others need an active or lifetime plan. */
export function effectivePlan(g: PlanFields): "basic" | "pro" | "max" {
  if (isOfficialGuild(g.id)) return "max";
  return (g.plan === "pro" || g.plan === "max") && (g.planLifetime || g.planStatus === "active") ? g.plan : "basic";
}

/** Paid perks (own watermark, higher API limits) need Pro or Max: an active or Founder lifetime plan, or the official server. */
export const hasPaidPlan = (g: PlanFields) => effectivePlan(g) !== "basic";

/**
 * The word KOBA as strokes in a 100-high box (about 250 wide), so the mark never needs a font: servers without one
 * would draw empty boxes in place of the letters.
 */
const KOBA_WORD = "M8 8V92M8 56L52 8M24 40L56 92" + "M102 8a26 42 0 1 0 0.1 0z" + "M150 8V92H174a20 21 0 0 0 0-42H150M150 50H170a18 21 0 0 0 0-42H150" + "M200 92L224 8L248 92M209 62H239";

/** The KOBA mark as SVG: a grey flame and the word KOBA, drawn as shapes (no font needed). */
export function kobaMarkSvg(w: number, opacity: number) {
  const h = Math.round(w * 0.3);
  const k = (h * 0.72) / 100;
  return {
    h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g fill="#d4d8e0" fill-opacity="${opacity}"><path transform="translate(0 ${h * 0.06}) scale(${h / 100})" d="M50 0C58 22 80 34 80 60a30 30 0 0 1-60 0c0-14 8-22 14-30 2 10 8 16 14 18C44 32 44 16 50 0z"/></g><path transform="translate(${h * 0.95} ${h * 0.14}) scale(${k})" d="${KOBA_WORD}" fill="none" stroke="#d4d8e0" stroke-opacity="${opacity}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };
}
