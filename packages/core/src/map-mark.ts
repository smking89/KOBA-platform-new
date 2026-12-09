/**
 * Map watermarks. Every KOBA map carries the KOBA mark in the same spot (bottom right), grey and
 * see-through so the map shows through it. Owners on a paid plan (Pro or Max) can use their own
 * mark instead and choose its transparency, size and position. Browser-safe.
 */
import { WATERMARK_PNG, WATERMARK_SIZE } from "./koba-watermark";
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
/** The KOBA mark: koba's faded flame, bottom right (its picture carries its own transparency). */
export const KOBA_MARK: MarkStyle = { opacity: 0.35, size: 0.1, position: "bottom-right" };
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
 * The KOBA mark as SVG: koba's own watermark picture (the faded flame mascot), drawn as it is. It carries its own
 * transparency, so the map shows through it. Embedded, so no font or file is needed.
 */
export function kobaMarkSvg(w: number) {
  const h = Math.round((w * WATERMARK_SIZE.h) / WATERMARK_SIZE.w);
  return {
    h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${WATERMARK_SIZE.w} ${WATERMARK_SIZE.h}"><image width="${WATERMARK_SIZE.w}" height="${WATERMARK_SIZE.h}" href="${WATERMARK_PNG}" xlink:href="${WATERMARK_PNG}"/></svg>`,
  };
}
