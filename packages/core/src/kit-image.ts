import { createHash } from "node:crypto";
import sharp, { type OverlayOptions } from "sharp";
import { prisma } from "./db";
import { getItem, itemImageUrls } from "./items";

/**
 * The picture for a marketplace kit, made on the server. It is tall, laid out like the in-game
 * inventory and the kit builder: Gear (7), Inventory (6 × 4) and Belt (6), each item in its slot with
 * its real picture (from the item CDN) and amount. Made once per kit contents and kept in the
 * database. A seller's uploaded cover wins.
 */
export const KIT_IMAGE_W = 900;
export const KIT_IMAGE_H = 1200;

type Item = { shortname: string; amount?: number; container?: string; slot?: number };

export function kitImageKey(title: string, items: Item[]): string {
  return createHash("sha256")
    .update(JSON.stringify(["v2", title, items.map((i) => [i.shortname, i.amount ?? 1, i.container ?? "", i.slot ?? -1])]))
    .digest("hex")
    .slice(0, 24);
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);

async function fetchItemPng(shortname: string, px: number, fetchImpl: typeof fetch): Promise<Buffer | null> {
  // Try each CDN in turn (one may refuse or be down).
  for (const url of itemImageUrls(shortname)) {
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 2_000_000) continue;
      return await sharp(buf, { limitInputPixels: 4_000_000 }).resize(px, px, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    } catch {
      // next CDN
    }
  }
  return null;
}

/** The item's name in its slot, for items whose picture can't be loaded. */
function placeholder(name: string, px: number): Buffer {
  const words = name.split(/\s+/);
  const lines: string[] = [];
  for (const w of words) {
    const last = lines.at(-1);
    if (last !== undefined && (last + " " + w).length <= 11) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w.slice(0, 11));
  }
  const fs = Math.round(px / 7);
  const shown = lines.slice(0, 3);
  const y0 = px / 2 - ((shown.length - 1) * fs * 1.15) / 2 + fs / 3;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}">${shown.map((l, n) => `<text x="50%" y="${y0 + n * fs * 1.15}" text-anchor="middle" font-family="sans-serif" font-size="${fs}" fill="#c9d3ff">${esc(l)}</text>`).join("")}</svg>`,
  );
}

const SECTIONS = [
  { container: "Wear", label: "GEAR", cols: 7, count: 7 },
  { container: "Main", label: "INVENTORY", cols: 6, count: 24 },
  { container: "Belt", label: "BELT", cols: 6, count: 6 },
] as const;

/** Puts each item in its slot. Items without a slot fill the first free inventory slots. */
export function placeItems(items: Item[]): Map<string, Item> {
  const at = new Map<string, Item>();
  const loose: Item[] = [];
  for (const it of items) {
    const sec = SECTIONS.find((s) => s.container === it.container);
    const key = `${it.container}:${it.slot}`;
    if (sec && Number.isInteger(it.slot) && it.slot! >= 0 && it.slot! < sec.count && !at.has(key)) at.set(key, it);
    else loose.push(it);
  }
  for (const it of loose) {
    for (const sec of [SECTIONS[1], SECTIONS[2], SECTIONS[0]]) {
      let placed = false;
      for (let n = 0; n < sec.count; n++) {
        if (!at.has(`${sec.container}:${n}`)) {
          at.set(`${sec.container}:${n}`, it);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
  }
  return at;
}

export async function renderKitImage(title: string, items: Item[], opts: { seller?: string; server?: string; fetchImpl?: typeof fetch } = {}): Promise<{ png: Buffer; complete: boolean }> {
  const f = opts.fetchImpl ?? fetch;
  const PAD = 40;
  const GAP = 12;
  const inner = KIT_IMAGE_W - PAD * 2;
  const placed = placeItems(items);
  const layers: OverlayOptions[] = [];
  let svg = "";
  let y = 170;
  const jobs: Promise<void>[] = [];
  let complete = true;
  for (const sec of SECTIONS) {
    const cell = Math.floor((inner - GAP * (sec.cols - 1)) / sec.cols);
    svg += `<text x="${PAD}" y="${y + 22}" font-family="sans-serif" font-weight="800" font-size="22" letter-spacing="2" fill="#ffc83d">${sec.label}</text>`;
    y += 36;
    for (let n = 0; n < sec.count; n++) {
      const left = PAD + (n % sec.cols) * (cell + GAP);
      const top = y + Math.floor(n / sec.cols) * (cell + GAP);
      const it = placed.get(`${sec.container}:${n}`);
      svg += `<rect x="${left}" y="${top}" width="${cell}" height="${cell}" rx="14" fill="${it ? "#0d1433" : "#000"}" fill-opacity="${it ? 0.85 : 0.22}" stroke="${it ? "#3a4f9a" : "#24306a"}" stroke-width="2"/>`;
      if (!it) continue;
      const pic = cell - 18;
      const name = getItem(it.shortname)?.name ?? it.shortname;
      jobs.push(
        fetchItemPng(it.shortname, pic, f).then((png) => {
          if (!png) complete = false;
          layers.push({ input: png ?? placeholder(name, pic), left: left + 9, top: top + 9 });
        }),
      );
      if ((it.amount ?? 1) > 1) {
        svg += `<text x="${left + cell - 8}" y="${top + cell - 9}" text-anchor="end" font-family="sans-serif" font-weight="700" font-size="${Math.round(cell / 5.2)}" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">×${(it.amount ?? 1).toLocaleString("en-US")}</text>`;
      }
    }
    y += Math.ceil(sec.count / sec.cols) * (cell + GAP) - GAP + 34;
  }
  await Promise.all(jobs);
  const sub = [opts.seller ? `@${opts.seller}` : "", opts.server ?? ""].filter(Boolean).join(" · ").slice(0, 60);
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${KIT_IMAGE_W}" height="${KIT_IMAGE_H}">
    <text x="${PAD}" y="92" font-family="sans-serif" font-weight="800" font-size="52" fill="#fff" stroke="#000" stroke-opacity="0.35" stroke-width="4" paint-order="stroke">${esc(title.slice(0, 26))}</text>
    <text x="${PAD}" y="132" font-family="sans-serif" font-size="24" fill="#c9d3ff">${esc(sub)}</text>
    ${svg}
    <text x="${KIT_IMAGE_W - PAD}" y="${KIT_IMAGE_H - 32}" text-anchor="end" font-family="sans-serif" font-weight="800" font-size="28" fill="#fff" fill-opacity="0.85">KOBA</text>
  </svg>`;
  // Slot boxes and labels go under the item pictures.
  layers.unshift({ input: Buffer.from(text), left: 0, top: 0 });
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${KIT_IMAGE_W}" height="${KIT_IMAGE_H}">
    <defs><radialGradient id="g" cx="30%" cy="20%" r="95%"><stop offset="0" stop-color="#2b3f94"/><stop offset="0.6" stop-color="#101a45"/><stop offset="1" stop-color="#050d22"/></radialGradient>
    <linearGradient id="r" x1="0" x2="1"><stop offset="0" stop-color="#e10600"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/><rect y="${KIT_IMAGE_H - 10}" width="100%" height="10" fill="url(#r)"/></svg>`);
  return { png: await sharp(bg).composite(layers).png({ compressionLevel: 9 }).toBuffer(), complete };
}

/** The kit picture for a listing: the seller's cover, or the made one (made now if missing or stale). */
export async function listingImage(listingId: string, fetchImpl?: typeof fetch): Promise<{ png: Buffer; etag: string; made: boolean } | null> {
  const l = await prisma.marketListing.findUnique({
    where: { id: listingId },
    select: { id: true, title: true, items: true, status: true, cover: true, coverSha: true, autoImage: true, autoImageKey: true, autoImageAt: true, seller: { select: { handle: true } }, claim: { select: { hostname: true } } },
  });
  if (!l || l.status === "removed") return null;
  if (l.cover) return { png: Buffer.from(l.cover), etag: l.coverSha ?? "cover", made: false };
  const items = (Array.isArray(l.items) ? l.items : []) as Item[];
  const key = kitImageKey(l.title, items);
  const fresh = l.autoImageAt && Date.now() - l.autoImageAt.getTime() < KIT_IMAGE_TTL_MS;
  if (l.autoImage && l.autoImageKey === key && fresh) return { png: Buffer.from(l.autoImage), etag: key, made: true };
  const { png, complete } = await renderKitImage(l.title, items, { seller: l.seller.handle, server: l.claim.hostname, fetchImpl });
  // Keep it only when every item picture loaded; otherwise try again on the next view.
  if (complete) await prisma.marketListing.update({ where: { id: l.id }, data: { autoImage: new Uint8Array(png), autoImageKey: key, autoImageAt: new Date() } });
  return { png, etag: complete ? key : "", made: true };
}

/** Made kit pictures contain Rust item art, so KOBA keeps them for an hour at most, then makes them again. */
export const KIT_IMAGE_TTL_MS = 3600_000;

/** Deletes stored kit pictures older than an hour. The bot runs this every few minutes. */
export async function purgeKitImages(now = new Date()) {
  const r = await prisma.marketListing.updateMany({
    where: { autoImage: { not: null }, OR: [{ autoImageAt: null }, { autoImageAt: { lt: new Date(now.getTime() - KIT_IMAGE_TTL_MS) } }] },
    data: { autoImage: null, autoImageKey: null, autoImageAt: null },
  });
  return r.count;
}

/** The seller's kit pictures for their backup file: smaller WebP copies, made fresh. */
export async function kitImagesForBackup(sellerId: string, limit = 25): Promise<{ listingId: string; title: string; kitName: string; uploaded: boolean; webp: string }[]> {
  const listings = await prisma.marketListing.findMany({ where: { sellerId, status: { not: "removed" } }, select: { id: true, title: true, kitName: true, coverSha: true }, orderBy: { createdAt: "desc" }, take: limit });
  const out = [];
  for (const l of listings) {
    const img = await listingImage(l.id).catch(() => null);
    if (!img) continue;
    const webp = await sharp(img.png).resize(450, 600, { fit: "inside" }).webp({ quality: 80 }).toBuffer();
    out.push({ listingId: l.id, title: l.title, kitName: l.kitName, uploaded: !!l.coverSha, webp: webp.toString("base64") });
  }
  return out;
}
