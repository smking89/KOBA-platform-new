import QRCode from "qrcode";
import { UserError } from "./errors";

/**
 * In-game QR codes (ASTRObot parity; method tested live on RCE, 15 Dec 2026). RCE has no picture command,
 * so the code is text: Unicode half blocks in ONE global.say message. Two module rows make one text row;
 * light modules are blocks and dark modules are spaces (WebRCON keeps spaces). The rows are wrapped in
 * <line-height=55%><mspace=0.52em>, use real newline bytes, and the say command has NO outer quotes
 * (quotes would show in chat). Error correction L keeps the code small: 21x21 fits ~17 characters,
 * 25x25 ~32. Up to four promo lines sit to the right of the middle rows.
 */

const WRAP_OPEN = "<line-height=55%><mspace=0.52em>";
const WRAP_CLOSE = "</mspace></line-height>";
const GOLD = "#FFD700";
export const QR_MAX_PROMO_LINES = 4;
export const QR_PROMO_LINE_LENGTH = 32;
/** Links longer than this make a code too big to read on a console screen. */
export const QR_MAX_URL = 80;

export function qrMatrix(url: string): boolean[][] {
  const value = url.trim();
  if (!value) throw new UserError("qr_url", "Give the link to turn into a QR code.");
  if (value.length > QR_MAX_URL) throw new UserError("qr_url", `That link is too long for an in-game QR code. Use a link of up to ${QR_MAX_URL} characters (a short link works best).`);
  const qr = QRCode.create(value, { errorCorrectionLevel: "L" });
  const size = qr.modules.size;
  const rows: boolean[][] = [];
  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) row.push(!!qr.modules.data[y * size + x]);
    rows.push(row);
  }
  // One light module of quiet zone all round.
  const blank = new Array<boolean>(size + 2).fill(false);
  return [blank, ...rows.map((r) => [false, ...r, false]), [...blank]];
}

/** Two module rows become one text row of half blocks. */
export function qrBlockRows(rows: boolean[][]): string[] {
  const out: string[] = [];
  for (let y = 0; y < rows.length; y += 2) {
    let line = "";
    for (let x = 0; x < rows[y]!.length; x++) {
      const top = rows[y]![x]!;
      const bottom = rows[y + 1]?.[x] ?? false;
      line += !top && !bottom ? "█" : !top && bottom ? "▀" : top && !bottom ? "▄" : " ";
    }
    out.push(line);
  }
  return out;
}

/** Promo words: split by | or new lines, plain text only, wrapped at spaces to 32 characters, 4 lines at most. */
export function qrPromoLines(promo: string): string[] {
  const parts = promo
    .split(/[|\n]/)
    .map((p) => p.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const lines: string[] = [];
  for (const part of parts) {
    let current = "";
    for (const word of part.split(" ")) {
      if (word.length > QR_PROMO_LINE_LENGTH) throw new UserError("qr_promo", `"${word.slice(0, 40)}" is longer than ${QR_PROMO_LINE_LENGTH} characters. Shorten it.`);
      if (!current) current = word;
      else if (current.length + 1 + word.length <= QR_PROMO_LINE_LENGTH) current += ` ${word}`;
      else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  if (lines.length > QR_MAX_PROMO_LINES) throw new UserError("qr_promo", `The words next to the QR code fit ${QR_MAX_PROMO_LINES} lines of up to ${QR_PROMO_LINE_LENGTH} characters. Shorten them.`);
  return lines;
}

/** First two promo lines gold and bold, the third small, the fourth small and bold. */
function promoMarkup(text: string, i: number) {
  if (i < 2) return `<color=${GOLD}><b>${text}</b></color>`;
  if (i === 2) return `<size=80%>${text}</size>`;
  return `<size=80%><b>${text}</b></size>`;
}

/** The QR message text: rows joined by real newlines, promo lines to the right of the middle rows. */
export function qrMessage(url: string, promo = ""): string {
  const plain = qrBlockRows(qrMatrix(url));
  const promos = qrPromoLines(promo);
  const first = Math.max(0, Math.ceil(plain.length / 2) - QR_MAX_PROMO_LINES);
  return plain
    .map((line, i) => {
      const p = i - first;
      const withPromo = p >= 0 && p < promos.length ? `${line}</mspace>  ${promoMarkup(promos[p]!, p)}<mspace=0.52em>` : line;
      return `${i === 0 ? WRAP_OPEN : ""}${withPromo}${i === plain.length - 1 ? WRAP_CLOSE : ""}`;
    })
    .join("\n");
}

/** The console command: global.say with no outer quotes, as tested live. */
export const qrSayCommand = (url: string, promo = "") => `global.say ${qrMessage(url, promo)}`;

// ---------------------------------------------------------------------------------------------------------
// In-game styles. Rust Console's own say may strip "special characters" (patch 1.12), and the WebRCON echo
// showed block characters as spaces, so KOBA can draw the code three ways and the owner keeps the one that
// shows and scans on their server (Broadcasts › QR test).

/**
 * blocks: half-block characters, two module rows per text row (smallest, the ASTRObot method).
 * mark:   plain spaces with a white <mark> highlight behind each light run, one module row per text row. ASCII
 *         only, so it survives a filter on special characters, but about 5,000 characters long.
 * (Plain "#" characters were tried too: phones can't read them, the glyphs are too thin.)
 */
export const QR_GAME_STYLES = ["blocks", "mark"] as const;
export type QrGameStyle = (typeof QR_GAME_STYLES)[number];
export const QR_GAME_STYLE_NAMES: Record<QrGameStyle, string> = { blocks: "A · Block characters", mark: "B · Highlight boxes" };
export const isQrGameStyle = (v: unknown): v is QrGameStyle => QR_GAME_STYLES.includes(v as QrGameStyle);

/** One module row per text row: light runs drawn with `light(n)`, dark runs as `n` spaces. */
function runRows(rows: boolean[][], light: (n: number) => string): string[] {
  return rows.map((row) => {
    let out = "";
    let x = 0;
    while (x < row.length) {
      const dark = row[x]!;
      let end = x;
      while (end + 1 < row.length && row[end + 1] === dark) end++;
      const n = end - x + 1;
      out += dark ? " ".repeat(n) : light(n);
      x = end + 1;
    }
    return out;
  });
}

const STYLE_WRAP: Record<QrGameStyle, { open: string; close: string; mspace: string }> = {
  blocks: { open: WRAP_OPEN, close: WRAP_CLOSE, mspace: "0.52em" },
  // One text row per module row: a tight line height keeps the modules close to square.
  mark: { open: "<line-height=60%><mspace=0.6em>", close: "</mspace></line-height>", mspace: "0.6em" },
};

/** The text rows of the code (no promo, no wrapper) in one style. */
export function qrGameRows(url: string, style: QrGameStyle = "blocks"): string[] {
  const m = qrMatrix(url);
  if (style === "blocks") return qrBlockRows(m);
  return runRows(m, (n) => `<mark=#FFFFFF>${" ".repeat(n)}</mark>`);
}

/** The QR message in one style: rows joined by real newlines, promo lines beside the middle rows. */
export function qrGameMessage(url: string, promo = "", style: QrGameStyle = "blocks"): string {
  if (style === "blocks") return qrMessage(url, promo);
  const rows = qrGameRows(url, style);
  const w = STYLE_WRAP[style];
  const promos = qrPromoLines(promo);
  // Two module rows per promo line keeps the words readable next to the taller code.
  const first = Math.max(0, Math.ceil(rows.length / 2) - promos.length);
  return rows
    .map((line, i) => {
      const p = (i - first) / 2;
      const withPromo = Number.isInteger(p) && p >= 0 && p < promos.length ? `${line}</mspace>  ${promoMarkup(promos[p]!, p)}<mspace=${w.mspace}>` : line;
      return `${i === 0 ? w.open : ""}${withPromo}${i === rows.length - 1 ? w.close : ""}`;
    })
    .join("\n");
}

/** The console command for one style: global.say with no outer quotes. */
export const qrGameSayCommand = (url: string, promo = "", style: QrGameStyle = "blocks") => `global.say ${qrGameMessage(url, promo, style)}`;
