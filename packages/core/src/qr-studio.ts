import sharp from "sharp";
import { prisma } from "./db";
import { UserError } from "./errors";
import { checkUpload } from "./uploads";
import { type QrDesign, type QrKind, QrInputError, cleanQrContent, cleanQrDesign, isQrSlug, newQrSlug, qrKind, qrTarget } from "./qr-design";

/** Saved (tracked) QR codes: the database side of KOBA QR Studio. Drawing lives in qr-design.ts. */

export const QR_MAX_PER_GUILD = 100;
/** Logos are redrawn to this many pixels square, so a data URL stays small. */
export const QR_LOGO_SIDE = 256;

const asUserError = (e: unknown): never => {
  if (e instanceof QrInputError) throw new UserError(`qr_${e.field}`, e.message);
  throw e;
};

export type QrInput = { name: string; kind: string; content: Record<string, unknown>; design: unknown };

/** Checks a tracked code's fields and returns what to store. */
export function checkTrackedQr(input: QrInput): { name: string; kind: QrKind; content: Record<string, string>; design: QrDesign } {
  const def = qrKind(input.kind);
  if (!def || !def.tracked) throw new UserError("qr_kind", "Pick a tracked QR type.");
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name) throw new UserError("qr_name", "Give the QR code a name.");
  try {
    const content = cleanQrContent(def.id, input.content);
    qrTarget(def.id, content); // throws on a bad link
    return { name, kind: def.id, content, design: cleanQrDesign(input.design) };
  } catch (e) {
    return asUserError(e);
  }
}

/** A logo upload: checked and scanned like every upload, then redrawn as a small PNG data URL. */
export async function qrLogoFromUpload(ctx: { guildId: string; userId: string; filename: string }, bytes: Uint8Array): Promise<string> {
  const checked = await checkUpload({ ...ctx, source: "web", purpose: "qr-logo" }, bytes, "image");
  if (checked.kind !== "image") throw new UserError("qr_logo", "Only PNG, JPEG, WebP or SVG pictures work as a logo.");
  const png = await sharp(checked.png).resize({ width: QR_LOGO_SIDE, height: QR_LOGO_SIDE, fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

async function freeSlug(): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const slug = newQrSlug();
    if (!(await prisma.qrCode.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  throw new Error("Couldn't find a free QR short link");
}

export async function createQrCode(guildId: string, userId: string, input: QrInput, logoImage: string | null) {
  const clean = checkTrackedQr(input);
  if ((await prisma.qrCode.count({ where: { guildId } })) >= QR_MAX_PER_GUILD) throw new UserError("qr_limit", `A server can keep ${QR_MAX_PER_GUILD} QR codes. Delete one first.`);
  return prisma.qrCode.create({ data: { guildId, slug: await freeSlug(), ...clean, logoImage, createdById: userId } });
}

/** Changes what a code holds or how it looks. The short link (and so the printed code) stays the same. */
export async function updateQrCode(guildId: string, id: string, input: QrInput, logoImage: string | null | undefined) {
  const row = await prisma.qrCode.findFirst({ where: { id, guildId } });
  if (!row) throw new UserError("qr_missing", "That QR code is gone.");
  const clean = checkTrackedQr({ ...input, kind: row.kind });
  return prisma.qrCode.update({ where: { id }, data: { ...clean, ...(logoImage !== undefined ? { logoImage } : {}) } });
}

export type QrScanResult = { kind: "redirect"; url: string } | { kind: "coupon"; name: string; code: string; headline: string; url: string | null } | null;

const utcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** One scan of /q/<slug>: counts it and says where to send the person. Paused or unknown codes give null. */
export async function recordQrScan(slug: string, now = new Date()): Promise<QrScanResult> {
  if (!isQrSlug(slug)) return null;
  const row = await prisma.qrCode.findUnique({ where: { slug } });
  if (!row || !row.enabled) return null;
  const content = (row.content ?? {}) as Record<string, string>;
  let target: string | null;
  try {
    target = qrTarget(row.kind as QrKind, content);
  } catch {
    return null;
  }
  const day = utcDay(now);
  await prisma.$transaction([
    prisma.qrCode.update({ where: { id: row.id }, data: { scans: { increment: 1 }, lastScanAt: now } }),
    prisma.qrScanDay.upsert({ where: { qrId_day: { qrId: row.id, day } }, create: { qrId: row.id, day, count: 1 }, update: { count: { increment: 1 } } }),
  ]);
  if (row.kind === "coupon") return { kind: "coupon", name: row.name, code: content.code ?? "", headline: content.headline ?? "", url: target };
  return target ? { kind: "redirect", url: target } : null;
}

/** Scans for each of the last `days` UTC days, oldest first, zero-filled. */
export async function qrScanHistory(qrId: string, days = 14, now = new Date()): Promise<{ day: string; count: number }[]> {
  const end = utcDay(now);
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  const rows = await prisma.qrScanDay.findMany({ where: { qrId, day: { gte: start } } });
  const byDay = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r.count]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    return { day, count: byDay.get(day) ?? 0 };
  });
}
