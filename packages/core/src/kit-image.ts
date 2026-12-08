import { createHash } from "node:crypto";
import sharp, { type OverlayOptions } from "sharp";
import { prisma } from "./db";
import { getItem, itemImageUrl } from "./items";
import { featuredItems } from "./kits";

/**
 * The picture for a marketplace kit, made on the server: the kit's real item pictures (from the
 * item CDN) with amounts, on a KOBA-style card. 1200 × 630, so it also works as the link preview.
 * Made once per kit contents and kept in the database. A seller's uploaded cover wins.
 */
export const KIT_IMAGE_W = 1200;
export const KIT_IMAGE_H = 630;

type Item = { shortname: string; amount?: number };

export function kitImageKey(title: string, items: Item[]): string {
  return createHash("sha256")
    .update(JSON.stringify([title, items.map((i) => [i.shortname, i.amount ?? 1])]))
    .digest("hex")
    .slice(0, 24);
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);

async function fetchItemPng(shortname: string, px: number, fetchImpl: typeof fetch): Promise<Buffer | null> {
  try {
    const res = await fetchImpl(itemImageUrl(shortname), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 2_000_000) return null;
    return await sharp(buf, { limitInputPixels: 4_000_000 }).resize(px, px, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  } catch {
    return null;
  }
}

/** A plain tile with the item's name, for items whose picture can't be loaded. */
function placeholder(name: string, px: number): Buffer {
  const label = esc(name.length > 14 ? `${name.slice(0, 13)}…` : name);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><rect x="2" y="2" width="${px - 4}" height="${px - 4}" rx="${px / 8}" fill="#1b2a5e" stroke="#3a4f9a" stroke-width="2"/><text x="50%" y="54%" text-anchor="middle" font-family="sans-serif" font-size="${Math.round(px / 8)}" fill="#c9d3ff">${label}</text></svg>`,
  );
}

export async function renderKitImage(title: string, items: Item[], opts: { seller?: string; server?: string; fetchImpl?: typeof fetch } = {}): Promise<{ png: Buffer; complete: boolean }> {
  const f = opts.fetchImpl ?? fetch;
  const sorted = featuredItems(items, (s) => getItem(s)?.category);
  const [main, ...rest] = sorted;
  const shown = rest.slice(0, 8);
  const MAIN = 300;
  const SMALL = 120;
  const layers: OverlayOptions[] = [];
  const mainPic = main ? await fetchItemPng(main.shortname, MAIN, f) : null;
  if (main) layers.push({ input: mainPic ?? placeholder(getItem(main.shortname)?.name ?? main.shortname, MAIN), left: 70, top: 170 });
  const pics = await Promise.all(shown.map((i) => fetchItemPng(i.shortname, SMALL - 20, f)));
  const complete = (!main || !!mainPic) && pics.every(Boolean);
  const gx = 440;
  const gy = 170;
  shown.forEach((i, n) => {
    const col = n % 4;
    const row = Math.floor(n / 4);
    const left = gx + col * (SMALL + 18);
    const top = gy + row * (SMALL + 30);
    layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SMALL}" height="${SMALL}"><rect width="${SMALL}" height="${SMALL}" rx="16" fill="#000" fill-opacity="0.28"/></svg>`), left, top });
    const pic = pics[n];
    layers.push({ input: pic ?? placeholder(getItem(i.shortname)?.name ?? i.shortname, SMALL - 20), left: left + 10, top: top + 10 });
    if ((i.amount ?? 1) > 1) {
      layers.push({
        input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SMALL}" height="30"><text x="${SMALL - 8}" y="22" text-anchor="end" font-family="sans-serif" font-weight="700" font-size="22" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">×${(i.amount ?? 1).toLocaleString("en-US")}</text></svg>`),
        left,
        top: top + SMALL - 30,
      });
    }
  });
  const more = rest.length - shown.length;
  const mainName = main ? (getItem(main.shortname)?.name ?? main.shortname) : "";
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="${KIT_IMAGE_W}" height="${KIT_IMAGE_H}">
    <text x="70" y="105" font-family="sans-serif" font-weight="800" font-size="56" fill="#fff" stroke="#000" stroke-opacity="0.35" stroke-width="4" paint-order="stroke">${esc(title.slice(0, 34))}</text>
    <text x="70" y="140" font-family="sans-serif" font-size="24" fill="#ffc83d">${esc([opts.seller ? `@${opts.seller}` : "", opts.server ?? ""].filter(Boolean).join(" · ").slice(0, 70))}</text>
    ${main && (main.amount ?? 1) > 1 ? `<text x="360" y="460" text-anchor="end" font-family="sans-serif" font-weight="700" font-size="32" fill="#fff" stroke="#000" stroke-width="4" paint-order="stroke">×${main.amount}</text>` : ""}
    <text x="220" y="520" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#c9d3ff">${esc(mainName.slice(0, 26))}</text>
    ${more > 0 ? `<text x="${gx}" y="${gy + 2 * (SMALL + 30) + 20}" font-family="sans-serif" font-size="24" fill="#c9d3ff">+${more} more</text>` : ""}
    <text x="${KIT_IMAGE_W - 40}" y="${KIT_IMAGE_H - 30}" text-anchor="end" font-family="sans-serif" font-weight="800" font-size="28" fill="#fff" fill-opacity="0.85">KOBA</text>
  </svg>`;
  layers.push({ input: Buffer.from(text), left: 0, top: 0 });
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${KIT_IMAGE_W}" height="${KIT_IMAGE_H}">
    <defs><radialGradient id="g" cx="25%" cy="45%" r="85%"><stop offset="0" stop-color="#2b3f94"/><stop offset="0.6" stop-color="#101a45"/><stop offset="1" stop-color="#050d22"/></radialGradient>
    <linearGradient id="r" x1="0" x2="1"><stop offset="0" stop-color="#e10600"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/><rect y="${KIT_IMAGE_H - 10}" width="100%" height="10" fill="url(#r)"/></svg>`);
  return { png: await sharp(bg).composite(layers).png({ compressionLevel: 9 }).toBuffer(), complete };
}

/** The kit picture for a listing: the seller's cover, or the made one (made now if missing or stale). */
export async function listingImage(listingId: string, fetchImpl?: typeof fetch): Promise<{ png: Buffer; etag: string } | null> {
  const l = await prisma.marketListing.findUnique({
    where: { id: listingId },
    select: { id: true, title: true, items: true, status: true, cover: true, coverSha: true, autoImage: true, autoImageKey: true, seller: { select: { handle: true } }, claim: { select: { hostname: true } } },
  });
  if (!l || l.status === "removed") return null;
  if (l.cover) return { png: Buffer.from(l.cover), etag: l.coverSha ?? "cover" };
  const items = (Array.isArray(l.items) ? l.items : []) as Item[];
  const key = kitImageKey(l.title, items);
  if (l.autoImage && l.autoImageKey === key) return { png: Buffer.from(l.autoImage), etag: key };
  const { png, complete } = await renderKitImage(l.title, items, { seller: l.seller.handle, server: l.claim.hostname, fetchImpl });
  // Keep it only when every item picture loaded; otherwise try again on the next view.
  if (complete) await prisma.marketListing.update({ where: { id: l.id }, data: { autoImage: new Uint8Array(png), autoImageKey: key } });
  return { png, etag: complete ? key : "" };
}
