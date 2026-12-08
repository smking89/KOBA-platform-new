import { createHash } from "node:crypto";
import { Resvg } from "@resvg/resvg-js";
import { Unzip, UnzipInflate } from "fflate";
import sharp from "sharp";
import { clamScan, ScannerUnavailable } from "./clamav";
import { prisma } from "./db";
import { UserError } from "./errors";

/**
 * The one way files come into KOBAbot, from Discord or the website. A file is only held in
 * memory (quarantine) until every check passes; nothing is saved or used before that.
 *
 *   1. rate and size limits
 *   2. real type from the file's first bytes, against an allowlist
 *   3. virus scan (ClamAV) of the whole file, and of every file inside a zip
 *   4. zips: count, size and expansion limits, no paths out, no hidden files, no zips in zips
 *   5. pictures are redrawn as fresh PNGs (SVGs drawn with no outside links), which strips
 *      hidden data
 *   6. JSON must be valid UTF-8 JSON; the caller then checks it against its file format
 * Every attempt is logged; refusals also go to the server's audit log.
 */
export const UPLOAD_LIMITS = {
  jsonBytes: 2 * 1024 * 1024,
  /** Backups can carry kit pictures. */
  backupBytes: 16 * 1024 * 1024,
  imageBytes: 512 * 1024,
  zipBytes: 10 * 1024 * 1024,
  zipEntries: 50,
  zipUnpackedBytes: 10 * 1024 * 1024,
  /** Unpacked size may be at most this many times the packed size (zip bomb guard). */
  zipMaxRatio: 100,
  imageMaxSide: 512,
  mapBytes: 8 * 1024 * 1024,
  mapMaxSide: 2048,
  mapMaxPixels: 8192 * 8192,
  imageMaxPixels: 4096 * 4096,
  perUserPerHour: 30,
} as const;

export type FileType = "png" | "jpeg" | "webp" | "gif" | "svg" | "zip" | "json";
export type UploadKind = "json" | "image" | "image-zip" | "map" | "avatar" | "banner";

/**
 * Public page pictures (players, servers, clans). JPEG, PNG and GIF (animated GIFs stay animated), plus WebP.
 * Each is redrawn to a fixed size: avatars square, banners 3:1. Animated ones become animated WebP.
 */
export const PROFILE_MEDIA = {
  avatar: { label: "Avatar", maxBytes: 4 * 1024 * 1024, minW: 128, minH: 128, maxSide: 4096, outW: 512, outH: 512 },
  banner: { label: "Banner", maxBytes: 8 * 1024 * 1024, minW: 960, minH: 240, maxSide: 6000, outW: 1500, outH: 500 },
  maxFrames: 200,
} as const;

export interface UploadContext {
  /** null for uploads not tied to a Discord server (marketplace covers). */
  guildId: string | null;
  userId: string;
  source: "web" | "discord";
  /** What the upload is for, e.g. "template", "backup", "clan-badge". */
  purpose: string;
  filename: string;
}

export type CheckedUpload =
  | { kind: "json"; value: unknown; sha256: string }
  | { kind: "image"; png: Buffer; width: number; height: number; sha256: string }
  | { kind: "map"; webp: Buffer; width: number; height: number; sha256: string }
  | { kind: "image-zip"; images: { name: string; png: Buffer; width: number; height: number }[]; sha256: string }
  | { kind: "avatar" | "banner"; webp: Buffer; width: number; height: number; animated: boolean; sha256: string };

class Rejected extends Error {}

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** What the bytes really are, whatever the file is called. Null = not allowed. */
export function sniffType(b: Uint8Array): FileType | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return "gif";
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06])) return "zip";
  // Text types: look at the start, skipping a byte-order mark and white space.
  const head = Buffer.from(b.subarray(0, 1024)).toString("utf8").replace(/^﻿/, "").trimStart();
  if (head.startsWith("{") || head.startsWith("[")) return "json";
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return "svg";
  return null;
}

const ALLOWED: Record<UploadKind, FileType[]> = {
  json: ["json"],
  image: ["png", "jpeg", "webp", "svg"],
  "image-zip": ["zip"],
  map: ["png", "jpeg", "webp"],
  avatar: ["png", "jpeg", "gif", "webp"],
  banner: ["png", "jpeg", "gif", "webp"],
};

async function scan(bytes: Uint8Array, what: string) {
  try {
    const r = await clamScan(bytes);
    if (!r.clean) throw new Rejected(`${what} contains malware (${r.virus}).`);
  } catch (e) {
    if (e instanceof ScannerUnavailable) throw new UserError("scanner_down", "Uploads are paused because the virus scanner isn't running. Try again later.");
    throw e;
  }
}

/** SVGs are only drawn if they have no scripts, no entities and no links to anything outside. */
function checkSvg(text: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Rejected("SVG files can't declare entities.");
  if (/<script|<foreignObject|\son\w+\s*=|javascript:/i.test(text)) throw new Rejected("SVG files can't contain scripts.");
  for (const m of text.matchAll(/(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)) {
    const href = m[1]!.trim();
    if (!(href.startsWith("#") || /^data:image\/(png|jpeg|webp);base64,/i.test(href))) throw new Rejected("SVG files can't link to other files.");
  }
  if (/url\(\s*["']?(?!#)/i.test(text)) throw new Rejected("SVG files can't link to other files.");
}

/** Redraws any allowed picture as a fresh PNG no bigger than imageMaxSide. */
async function redraw(bytes: Uint8Array, type: FileType): Promise<{ png: Buffer; width: number; height: number }> {
  let input: Buffer = Buffer.from(bytes);
  if (type === "svg") {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    checkSvg(text);
    try {
      input = Buffer.from(new Resvg(text, { fitTo: { mode: "width", value: UPLOAD_LIMITS.imageMaxSide }, font: { loadSystemFonts: false } }).render().asPng());
    } catch {
      throw new Rejected("That SVG couldn't be drawn.");
    }
  }
  try {
    const { data, info } = await sharp(input, { limitInputPixels: UPLOAD_LIMITS.imageMaxPixels, failOn: "error", animated: false })
      .rotate()
      .resize({ width: UPLOAD_LIMITS.imageMaxSide, height: UPLOAD_LIMITS.imageMaxSide, fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer({ resolveWithObject: true });
    return { png: data, width: info.width, height: info.height };
  } catch {
    throw new Rejected("That picture is damaged or too large to open.");
  }
}

/** Redraws a map picture as a fresh WebP up to mapMaxSide, keeping detail for the grid. */
async function redrawMap(bytes: Uint8Array): Promise<{ webp: Buffer; width: number; height: number }> {
  try {
    const { data, info } = await sharp(Buffer.from(bytes), { limitInputPixels: UPLOAD_LIMITS.mapMaxPixels, failOn: "error", animated: false })
      .rotate()
      .resize({ width: UPLOAD_LIMITS.mapMaxSide, height: UPLOAD_LIMITS.mapMaxSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { webp: data, width: info.width, height: info.height };
  } catch {
    throw new Rejected("That map picture is damaged or too large to open.");
  }
}

/** Checks a public page picture's size, then redraws it at its fixed size. Animated GIFs stay animated (as WebP). */
async function redrawProfile(bytes: Uint8Array, kind: "avatar" | "banner"): Promise<{ webp: Buffer; width: number; height: number; animated: boolean }> {
  const rule = PROFILE_MEDIA[kind];
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(Buffer.from(bytes), { limitInputPixels: rule.maxSide * rule.maxSide, failOn: "error", animated: true }).metadata();
  } catch {
    throw new Rejected(`That ${rule.label.toLowerCase()} is damaged or too large to open.`);
  }
  const frames = meta.pages ?? 1;
  const w = meta.width ?? 0;
  const h = meta.pageHeight ?? meta.height ?? 0;
  if (w < rule.minW || h < rule.minH) throw new Rejected(`${rule.label}s must be at least ${rule.minW} x ${rule.minH} pixels. This one is ${w} x ${h}.`);
  if (w > rule.maxSide || h > rule.maxSide) throw new Rejected(`${rule.label}s can be at most ${rule.maxSide} pixels on a side.`);
  if (frames > PROFILE_MEDIA.maxFrames) throw new Rejected(`Animated ${rule.label.toLowerCase()}s can have at most ${PROFILE_MEDIA.maxFrames} frames.`);
  const animated = frames > 1;
  try {
    const { data, info } = await sharp(Buffer.from(bytes), { limitInputPixels: rule.maxSide * rule.maxSide * Math.min(frames, PROFILE_MEDIA.maxFrames), failOn: "error", animated })
      .rotate()
      .resize({ width: rule.outW, height: rule.outH, fit: "cover", position: "attention" })
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    return { webp: data, width: info.width, height: info.pageHeight ?? info.height, animated };
  } catch {
    throw new Rejected(`That ${rule.label.toLowerCase()} couldn't be redrawn.`);
  }
}

/** Safe base name for a zip entry, or a refusal. Directories return null. */
export function zipEntryName(raw: string): string | null {
  if (raw.endsWith("/")) return null;
  if (raw.includes("\\") || raw.includes("\0") || raw.startsWith("/") || /^[a-z]:/i.test(raw)) throw new Rejected(`"${raw}" has an unsafe path.`);
  const parts = raw.split("/");
  if (parts.some((p) => p === ".." || p === ".")) throw new Rejected(`"${raw}" tries to leave the folder.`);
  if (parts.some((p) => p.startsWith(".") || p === "__MACOSX")) return "";
  return parts[parts.length - 1]!;
}

/** Unpacks a zip in memory, counting every byte so a zip bomb is stopped early. */
export function unpackZip(bytes: Uint8Array): { name: string; data: Uint8Array }[] {
  const L = UPLOAD_LIMITS;
  const maxTotal = Math.min(L.zipUnpackedBytes, bytes.length * L.zipMaxRatio);
  const out: { name: string; data: Uint8Array }[] = [];
  let total = 0;
  let problem: string | null = null;
  const uz = new Unzip();
  uz.register(UnzipInflate);
  uz.onfile = (f) => {
    if (problem) return;
    let name: string | null;
    try {
      name = zipEntryName(f.name);
    } catch (e) {
      problem = (e as Error).message;
      return;
    }
    if (!name) return; // folders and hidden/system files are skipped
    if (out.length >= L.zipEntries) {
      problem = `The zip has more than ${L.zipEntries} files.`;
      return;
    }
    const parts: Uint8Array[] = [];
    let size = 0;
    f.ondata = (err, chunk, final) => {
      if (problem) return;
      if (err) {
        problem = "The zip is damaged.";
        return;
      }
      size += chunk.length;
      total += chunk.length;
      if (size > L.imageBytes) {
        problem = `"${name}" is bigger than ${L.imageBytes / 1024} KB.`;
        f.terminate();
        return;
      }
      if (total > maxTotal) {
        problem = "The zip unpacks to far more than its size. It may be a zip bomb.";
        f.terminate();
        return;
      }
      parts.push(chunk);
      if (final) out.push({ name: name!, data: Buffer.concat(parts) });
    };
    try {
      f.start();
    } catch {
      problem = "The zip uses a packing method KOBAbot can't read.";
    }
  };
  try {
    uz.push(bytes, true);
  } catch {
    if (!problem) problem = "The zip is damaged.";
  }
  if (problem) throw new Rejected(problem);
  if (out.length === 0) throw new Rejected("The zip has no pictures in it.");
  const names = new Set<string>();
  for (const e of out) {
    if (names.has(e.name.toLowerCase())) throw new Rejected(`The zip has two files called "${e.name}".`);
    names.add(e.name.toLowerCase());
  }
  // Natural order, so rank-2 comes before rank-10.
  return out.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
}

async function log(ctx: UploadContext, size: number, sha256: string, accepted: boolean, reason?: string) {
  await prisma.uploadLog.create({
    data: { guildId: ctx.guildId, userId: ctx.userId, source: ctx.source, purpose: ctx.purpose, filename: ctx.filename.slice(0, 200), size, sha256, accepted, reason },
  });
  if (!accepted && ctx.guildId) {
    await prisma.auditLog.create({
      data: { guildId: ctx.guildId, actorId: ctx.userId, action: "upload_rejected", target: ctx.filename.slice(0, 200), details: { purpose: ctx.purpose, source: ctx.source, size, sha256, reason } },
    });
  }
}

/** Runs every check. Returns the cleaned content, or throws a UserError saying why it was refused. */
export async function checkUpload(ctx: UploadContext, bytes: Uint8Array, kind: UploadKind, now = new Date()): Promise<CheckedUpload> {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const since = new Date(now.getTime() - 3600_000);
  const recent = await prisma.uploadLog.count({ where: { ...(ctx.guildId ? { guildId: ctx.guildId } : {}), userId: ctx.userId, createdAt: { gte: since } } });
  if (recent >= UPLOAD_LIMITS.perUserPerHour) throw new UserError("upload_rate", "You've uploaded a lot of files this hour. Try again later.");

  try {
    const cap =
      kind === "json" ? (ctx.purpose === "backup" ? UPLOAD_LIMITS.backupBytes : UPLOAD_LIMITS.jsonBytes) : kind === "image" ? UPLOAD_LIMITS.imageBytes : kind === "map" ? UPLOAD_LIMITS.mapBytes : kind === "avatar" || kind === "banner" ? PROFILE_MEDIA[kind].maxBytes : UPLOAD_LIMITS.zipBytes;
    if (bytes.length === 0) throw new Rejected("The file is empty.");
    if (bytes.length > cap) throw new Rejected(`The file is too big (${Math.round(cap / 1024)} KB max).`);
    const type = sniffType(bytes);
    if (!type || !ALLOWED[kind].includes(type)) throw new Rejected(kind === "json" ? "That isn't a KOBAbot file." : kind === "image" ? "Only PNG, JPEG, WebP or SVG pictures are allowed." : kind === "map" ? "Only PNG, JPEG or WebP maps are allowed." : kind === "avatar" || kind === "banner" ? "Only JPEG, PNG, GIF or WebP pictures are allowed." : "Only a .zip of pictures is allowed.");
    await scan(bytes, "The file");

    let result: CheckedUpload;
    if (kind === "json") {
      let value: unknown;
      try {
        value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } catch {
        throw new Rejected("That isn't a KOBAbot file.");
      }
      result = { kind, value, sha256 };
    } else if (kind === "image") {
      result = { kind, ...(await redraw(bytes, type)), sha256 };
    } else if (kind === "map") {
      result = { kind, ...(await redrawMap(bytes)), sha256 };
    } else if (kind === "avatar" || kind === "banner") {
      result = { kind, ...(await redrawProfile(bytes, kind)), sha256 };
    } else {
      const images = [];
      for (const entry of unpackZip(bytes)) {
        const t = sniffType(entry.data);
        if (t === "zip") throw new Rejected(`"${entry.name}" is a zip inside the zip. Only pictures are allowed.`);
        if (!t || !ALLOWED.image.includes(t)) throw new Rejected(`"${entry.name}" isn't a PNG, JPEG, WebP or SVG picture.`);
        await scan(entry.data, `"${entry.name}"`);
        images.push({ name: entry.name, ...(await redraw(entry.data, t)) });
      }
      result = { kind, images, sha256 };
    }
    await log(ctx, bytes.length, sha256, true);
    return result;
  } catch (e) {
    if (e instanceof Rejected) {
      await log(ctx, bytes.length, sha256, false, e.message);
      throw new UserError("upload_rejected", e.message);
    }
    if (e instanceof UserError) {
      await log(ctx, bytes.length, sha256, false, e.message);
      throw e;
    }
    throw e;
  }
}
