import { prisma } from "./db";
import { SHORTNAME } from "./kits";

/**
 * The KOBA skin catalogue (Rust Console store skins). Pictures load from SKIN_IMAGE_BASE/<id>.webp
 * (or a full URL per skin), never stored by KOBA. Skins can only be applied by players who own them.
 */
export function skinImageUrl(id: number, imageUrl?: string | null): string | null {
  if (imageUrl && /^https:\/\//.test(imageUrl)) return imageUrl;
  const base = process.env.SKIN_IMAGE_BASE ?? process.env.NEXT_PUBLIC_SKIN_IMAGE_BASE;
  return base ? `${base.replace(/\/$/, "")}/${id}.webp` : null;
}

export interface SkinImportRow {
  id: number;
  shortname: string;
  name: string;
  category?: string;
  releasedAt?: string | null;
  imageUrl?: string | null;
}

const CATEGORIES = new Set(["weapons", "clothing", "items", "tools"]);

/**
 * Reads a catalogue file. Accepts an array or { skins | items | data: [...] }, with common field names
 * (id / catalogId / skinId, shortname / item / itemShortname, name / title, released / releaseDate).
 */
export function parseSkinCatalog(raw: unknown): { rows: SkinImportRow[]; skipped: number } {
  const o = raw as Record<string, unknown>;
  const list = (Array.isArray(raw) ? raw : (o?.skins ?? o?.items ?? o?.data ?? [])) as Record<string, unknown>[];
  const rows: SkinImportRow[] = [];
  let skipped = 0;
  for (const r of Array.isArray(list) ? list : []) {
    const id = Number(r.id ?? r.catalogId ?? r.skinId);
    const shortname = String(r.shortname ?? r.itemShortname ?? r.item ?? "").toLowerCase();
    const name = String(r.name ?? r.title ?? "").trim().slice(0, 120);
    if (!Number.isInteger(id) || id <= 0 || !SHORTNAME.test(shortname) || !name) {
      skipped++;
      continue;
    }
    const cat = String(r.category ?? r.type ?? "items").toLowerCase();
    const released = r.releasedAt ?? r.released ?? r.releaseDate ?? null;
    const imageUrl = typeof r.imageUrl === "string" && r.imageUrl.startsWith("https://") ? r.imageUrl : null;
    rows.push({ id, shortname, name, category: CATEGORIES.has(cat) ? cat : "items", releasedAt: typeof released === "string" ? released : null, imageUrl });
  }
  return { rows, skipped };
}

export async function importSkins(rows: SkinImportRow[]) {
  let n = 0;
  for (const r of rows) {
    const released = r.releasedAt ? new Date(r.releasedAt) : null;
    const data = { shortname: r.shortname, name: r.name, category: r.category ?? "items", releasedAt: released && !Number.isNaN(released.getTime()) ? released : null, imageUrl: r.imageUrl ?? null };
    await prisma.skin.upsert({ where: { id: r.id }, create: { id: r.id, ...data }, update: data });
    n++;
  }
  return n;
}
