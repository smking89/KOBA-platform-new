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

/** Paid perks (own watermark) need an active Pro or Max plan, or a Founder lifetime plan. */
export function hasPaidPlan(g: { plan: string; planStatus: string; planLifetime: boolean }) {
  return (g.plan === "pro" || g.plan === "max") && (g.planLifetime || g.planStatus === "active");
}

/** The KOBA mark as SVG: a grey flame outline and the word KOBA. */
export function kobaMarkSvg(w: number, opacity: number) {
  const h = Math.round(w * 0.3);
  const fs = Math.round(h * 0.78);
  return {
    h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g fill="#d4d8e0" fill-opacity="${opacity}"><path transform="translate(0 ${h * 0.06}) scale(${h / 100})" d="M50 0C58 22 80 34 80 60a30 30 0 0 1-60 0c0-14 8-22 14-30 2 10 8 16 14 18C44 32 44 16 50 0z"/><text x="${h * 0.92}" y="${h * 0.8}" font-family="sans-serif" font-weight="800" font-size="${fs}" letter-spacing="1">KOBA</text></g></svg>`,
  };
}

