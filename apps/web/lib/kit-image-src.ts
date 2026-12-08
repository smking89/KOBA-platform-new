import { kitImageKey } from "@kobabot/core";

/** The kit picture's address. The version changes when the owner's picture or the kit's items change. */
export function kitImageSrc(l: { id: string; title: string; coverSha?: string | null; items: unknown }) {
  const items = (Array.isArray(l.items) ? l.items : []) as { shortname: string; amount?: number }[];
  return `/api/market/kit-image/${l.id}?v=${(l.coverSha ?? kitImageKey(l.title, items)).slice(0, 12)}`;
}
