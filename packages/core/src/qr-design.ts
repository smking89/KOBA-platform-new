import QRCode from "qrcode";

/**
 * KOBA QR Studio: what a QR code holds and how it looks. Pure code (no database), so the web page can draw
 * the live preview in the browser and the server can draw the same picture.
 *
 * Tracked codes point at a KOBA short link (/q/<slug>) that forwards to the real target and counts scans,
 * so the target can change later without printing a new code. Plain codes hold their content directly.
 */

export type QrKind = "url" | "discord" | "promo" | "coupon" | "text" | "wifi" | "email" | "sms";

export type QrField = { id: string; label: string; placeholder?: string; max: number; multiline?: boolean; required?: boolean; secret?: boolean };

export const QR_KINDS: { id: QrKind; title: string; text: string; tracked: boolean; fields: QrField[] }[] = [
  { id: "url", title: "Link", text: "Send people to any website", tracked: true, fields: [{ id: "url", label: "Link", placeholder: "https://", max: 500, required: true }] },
  { id: "discord", title: "Discord invite", text: "Join your Discord in one scan", tracked: true, fields: [{ id: "invite", label: "Invite link or code", placeholder: "discord.gg/yourserver", max: 120, required: true }] },
  {
    id: "promo",
    title: "Store or VIP promo",
    text: "Your store or VIP page, with promo words for in-game",
    tracked: true,
    fields: [
      { id: "url", label: "Store link", placeholder: "https://", max: 500, required: true },
      { id: "promo", label: "Promo words (use | for new lines)", placeholder: "FREE VIP+ | CODE FREE", max: 120 },
    ],
  },
  {
    id: "coupon",
    title: "Coupon",
    text: "Show a code and what it gets you",
    tracked: true,
    fields: [
      { id: "code", label: "Coupon code", placeholder: "WIPE20", max: 40, required: true },
      { id: "headline", label: "What it gets", placeholder: "20% off VIP this wipe", max: 80, required: true },
      { id: "url", label: "Where to use it (optional)", placeholder: "https://", max: 500 },
    ],
  },
  { id: "text", title: "Text", text: "A short message, no internet needed", tracked: false, fields: [{ id: "text", label: "Text", max: 500, multiline: true, required: true }] },
  {
    id: "wifi",
    title: "Wi-Fi",
    text: "Join a Wi-Fi network",
    tracked: false,
    fields: [
      { id: "ssid", label: "Network name", max: 64, required: true },
      { id: "password", label: "Password (empty for an open network)", max: 64, secret: true },
    ],
  },
  {
    id: "email",
    title: "Email",
    text: "Start an email with the words filled in",
    tracked: false,
    fields: [
      { id: "to", label: "Email address", placeholder: "support@example.com", max: 120, required: true },
      { id: "subject", label: "Subject", max: 120 },
      { id: "body", label: "Message", max: 400, multiline: true },
    ],
  },
  {
    id: "sms",
    title: "Text message (SMS)",
    text: "Start a text message",
    tracked: false,
    fields: [
      { id: "phone", label: "Phone number", placeholder: "+15551234567", max: 20, required: true },
      { id: "body", label: "Message", max: 300, multiline: true },
    ],
  },
];

export const qrKind = (id: string) => QR_KINDS.find((k) => k.id === id);

export class QrInputError extends Error {
  field: string;
  constructor(field: string, message: string) {
    super(message);
    this.field = field;
  }
}

/** Every field trimmed and cut to its limit; a missing required field throws. */
export function cleanQrContent(kind: QrKind, raw: Record<string, unknown>): Record<string, string> {
  const def = qrKind(kind);
  if (!def) throw new QrInputError("kind", "Pick a QR type.");
  const out: Record<string, string> = {};
  for (const f of def.fields) {
    const v = String(raw[f.id] ?? "").trim().slice(0, f.max);
    if (f.required && !v) throw new QrInputError(f.id, `${f.label} is needed.`);
    if (v) out[f.id] = v;
  }
  return out;
}

/** "example.com/x" → "https://example.com/x". Only http and https links are allowed. */
export function normaliseUrl(value: string, field = "url"): string {
  let v = value.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = `https://${v}`;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    throw new QrInputError(field, "That doesn't look like a link.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new QrInputError(field, "Only http and https links work.");
  if (!u.hostname.includes(".")) throw new QrInputError(field, "That doesn't look like a link.");
  return u.toString();
}

/** "discord.gg/abc", "https://discord.com/invite/abc" or "abc" → "https://discord.gg/abc". */
export function discordInviteUrl(value: string): string {
  const v = value.trim();
  const m = /(?:discord(?:app)?\.(?:gg|com\/invite)\/)([\w-]{2,40})\/?$/i.exec(v) ?? /^([\w-]{2,40})$/.exec(v);
  if (!m) throw new QrInputError("invite", "Use a Discord invite link like discord.gg/yourserver.");
  return `https://discord.gg/${m[1]}`;
}

/** Where a tracked code's short link sends people. A coupon without a link opens KOBA's coupon page. */
export function qrTarget(kind: QrKind, content: Record<string, string>): string | null {
  if (kind === "discord") return discordInviteUrl(content.invite ?? "");
  if (kind === "url" || kind === "promo") return normaliseUrl(content.url ?? "");
  if (kind === "coupon") return content.url ? normaliseUrl(content.url) : null;
  return null;
}

const wifiEscape = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");

/** What a plain (untracked) code holds. */
export function qrStaticPayload(kind: QrKind, content: Record<string, string>): string {
  switch (kind) {
    case "text":
      return content.text ?? "";
    case "wifi":
      return content.password
        ? `WIFI:T:WPA;S:${wifiEscape(content.ssid ?? "")};P:${wifiEscape(content.password)};;`
        : `WIFI:T:nopass;S:${wifiEscape(content.ssid ?? "")};;`;
    case "email": {
      const to = content.to ?? "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new QrInputError("to", "That doesn't look like an email address.");
      const q = new URLSearchParams();
      if (content.subject) q.set("subject", content.subject);
      if (content.body) q.set("body", content.body);
      const qs = q.toString().replace(/\+/g, "%20");
      return `mailto:${to}${qs ? `?${qs}` : ""}`;
    }
    case "sms": {
      const phone = (content.phone ?? "").replace(/[^\d+]/g, "");
      if (phone.replace(/\D/g, "").length < 5) throw new QrInputError("phone", "That doesn't look like a phone number.");
      return `SMSTO:${phone}:${content.body ?? ""}`;
    }
    case "url":
    case "promo":
      return normaliseUrl(content.url ?? "");
    case "discord":
      return discordInviteUrl(content.invite ?? "");
    case "coupon":
      return content.url ? normaliseUrl(content.url) : `${content.code ?? ""} - ${content.headline ?? ""}`;
  }
}

/** Short link slugs: 6 letters and numbers with no look-alikes (0/O, 1/l/I). */
const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function newQrSlug(random: (n: number) => number = (n) => Math.floor(Math.random() * n)): string {
  for (;;) {
    let s = "";
    for (let i = 0; i < 6; i++) s += SLUG_ALPHABET[random(SLUG_ALPHABET.length)];
    if (!s.startsWith("qtest")) return s;
  }
}

/** Short links kept for the in-game QR test: same length as a real code, so the test is fair. */
export const QR_TEST_SLUGS = { qtesta: "blocks", qtestb: "mark" } as const;
export const qrTestStyle = (slug: string) => (QR_TEST_SLUGS as Record<string, "blocks" | "mark">)[slug] ?? null;
export const isQrSlug = (s: string) => /^[a-hjkmnp-z2-9]{6}$/.test(s);

// ---------------------------------------------------------------------------------------------------------
// Design

export const QR_PATTERNS = ["square", "dots", "rounded", "diamond", "bars"] as const;
export const QR_EYE_FRAMES = ["square", "rounded", "circle"] as const;
export const QR_EYE_DOTS = ["square", "rounded", "circle"] as const;
export const QR_FRAMES = ["none", "scan-bottom", "scan-top", "badge"] as const;
export const QR_LOGOS = ["none", "koba", "text", "image"] as const;

export type QrDesign = {
  fg: string;
  bg: string;
  pattern: (typeof QR_PATTERNS)[number];
  eyeFrame: (typeof QR_EYE_FRAMES)[number];
  eyeDot: (typeof QR_EYE_DOTS)[number];
  eyeFrameColor: string;
  eyeDotColor: string;
  frame: (typeof QR_FRAMES)[number];
  frameColor: string;
  frameText: string;
  logo: (typeof QR_LOGOS)[number];
  logoText: string;
};

export const DEFAULT_QR_DESIGN: QrDesign = {
  fg: "#000000",
  bg: "#FFFFFF",
  pattern: "square",
  eyeFrame: "square",
  eyeDot: "square",
  eyeFrameColor: "#000000",
  eyeDotColor: "#000000",
  frame: "none",
  frameColor: "#000000",
  frameText: "SCAN ME",
  logo: "none",
  logoText: "KOBA",
};

/** Ready-made colour pairs (dot colour on background), like qrcreator's swatches. */
export const QR_SWATCHES: { fg: string; bg: string }[] = [
  { fg: "#000000", bg: "#FFFFFF" },
  { fg: "#0B57D0", bg: "#E8F0FE" },
  { fg: "#0F7B5F", bg: "#E6F6F0" },
  { fg: "#8A7400", bg: "#FFF8D6" },
  { fg: "#B00020", bg: "#FDE7EA" },
  { fg: "#FFFFFF", bg: "#0B1026" },
];

const HEX = /^#[0-9a-f]{6}$/i;
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => (list.includes(v as T) ? (v as T) : d);
const colour = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toUpperCase() : d);
/** Letters, numbers and simple punctuation only, so text can't break out of the SVG. */
const label = (v: unknown, d: string, max: number) => {
  const s = typeof v === "string" ? v.replace(/[^\p{L}\p{N} !?.,:'#&+-]/gu, "").replace(/\s+/g, " ").trim().slice(0, max) : "";
  return s || d;
};

/** Any saved or posted design made safe: unknown values fall back to the default. */
export function cleanQrDesign(raw: unknown): QrDesign {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_QR_DESIGN;
  return {
    fg: colour(r.fg, d.fg),
    bg: colour(r.bg, d.bg),
    pattern: pick(QR_PATTERNS, r.pattern, d.pattern),
    eyeFrame: pick(QR_EYE_FRAMES, r.eyeFrame, d.eyeFrame),
    eyeDot: pick(QR_EYE_DOTS, r.eyeDot, d.eyeDot),
    eyeFrameColor: colour(r.eyeFrameColor, d.eyeFrameColor),
    eyeDotColor: colour(r.eyeDotColor, d.eyeDotColor),
    frame: pick(QR_FRAMES, r.frame, d.frame),
    frameColor: colour(r.frameColor, d.frameColor),
    frameText: label(r.frameText, d.frameText, 16),
    logo: pick(QR_LOGOS, r.logo, d.logo),
    logoText: label(r.logoText, d.logoText, 8),
  };
}

/** Relative brightness 0-1 of a #RRGGBB colour. */
function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

/** Contrast ratio between two colours (1 = same, 21 = black on white). */
export function contrastRatio(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** Warnings shown beside the preview; scanners struggle with low contrast or light dots on dark. */
export function qrDesignWarnings(d: QrDesign): string[] {
  const out: string[] = [];
  const worst = Math.min(contrastRatio(d.fg, d.bg), contrastRatio(d.eyeFrameColor, d.bg), contrastRatio(d.eyeDotColor, d.bg));
  if (worst < 3) out.push("The colours are too close. Use a dark colour on a light background so phones can scan it.");
  else if (luminance(d.fg) > luminance(d.bg)) out.push("Light dots on a dark background don't scan on some phones. Test it before you print it.");
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => Number(v.toFixed(2));

/** The module grid. A logo needs error correction H so the hidden middle still scans. */
export function qrModules(payload: string, withLogo: boolean): boolean[][] {
  if (!payload) throw new QrInputError("content", "There's nothing to put in the code yet.");
  let qr: ReturnType<typeof QRCode.create>;
  try {
    qr = QRCode.create(payload, { errorCorrectionLevel: withLogo ? "H" : "M" });
  } catch {
    throw new QrInputError("content", "That's too much for one QR code. Shorten it.");
  }
  const size = qr.modules.size;
  const rows: boolean[][] = [];
  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) row.push(!!qr.modules.data[y * size + x]);
    rows.push(row);
  }
  return rows;
}

const inEye = (x: number, y: number, size: number) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);

function moduleShapes(rows: boolean[][], d: QrDesign, hole: (x: number, y: number) => boolean): string {
  const size = rows.length;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && rows[y]![x]! && !inEye(x, y, size) && !hole(x, y);
  const parts: string[] = [];
  if (d.pattern === "bars") {
    for (let x = 0; x < size; x++) {
      let y = 0;
      while (y < size) {
        if (!on(x, y)) {
          y++;
          continue;
        }
        let end = y;
        while (on(x, end + 1)) end++;
        parts.push(`<rect x="${n(x + 0.1)}" y="${n(y + 0.1)}" width="0.8" height="${n(end - y + 0.8)}" rx="0.4"/>`);
        y = end + 1;
      }
    }
    return parts.join("");
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!on(x, y)) continue;
      if (d.pattern === "dots") parts.push(`<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.42"/>`);
      else if (d.pattern === "rounded") parts.push(`<rect x="${x + 0.05}" y="${y + 0.05}" width="0.9" height="0.9" rx="0.32"/>`);
      else if (d.pattern === "diamond") parts.push(`<path d="M${x + 0.5} ${y}L${x + 1} ${y + 0.5}L${x + 0.5} ${y + 1}L${x} ${y + 0.5}Z"/>`);
      else parts.push(`<rect x="${x}" y="${y}" width="1.02" height="1.02"/>`);
    }
  return parts.join("");
}

function eyes(size: number, d: QrDesign): string {
  const frameR = d.eyeFrame === "circle" ? 3 : d.eyeFrame === "rounded" ? 1.6 : 0;
  const dotR = d.eyeDot === "circle" ? 1.5 : d.eyeDot === "rounded" ? 0.8 : 0;
  return [
    [0, 0],
    [size - 7, 0],
    [0, size - 7],
  ]
    .map(
      ([x, y]) =>
        `<rect x="${x! + 0.5}" y="${y! + 0.5}" width="6" height="6" rx="${frameR}" fill="none" stroke="${d.eyeFrameColor}" stroke-width="1"/>` +
        `<rect x="${x! + 2}" y="${y! + 2}" width="3" height="3" rx="${dotR}" fill="${d.eyeDotColor}"/>`,
    )
    .join("");
}

export type QrSvgOptions = {
  /** Picture for logo "koba" or "image" (a data: URL, so the SVG works on its own and in a canvas). */
  logoHref?: string | null;
  /** Pixel size of one module. */
  scale?: number;
};

/** The finished QR picture as one SVG document. */
export function renderQrSvg(payload: string, design: QrDesign, opts: QrSvgOptions = {}): string {
  const d = cleanQrDesign(design);
  const withLogo = d.logo === "text" || ((d.logo === "koba" || d.logo === "image") && !!opts.logoHref);
  const rows = qrModules(payload, withLogo);
  const size = rows.length;
  const quiet = 4;
  // Logo box: about a fifth of the code, centred, with a light margin cleared around it.
  const box = withLogo ? Math.max(5, Math.round(size * 0.22) | 1) : 0;
  const lo = (size - box) / 2;
  const hole = (x: number, y: number) => withLogo && x >= lo - 1 && x < lo + box + 1 && y >= lo - 1 && y < lo + box + 1;

  let logo = "";
  if (withLogo) {
    if (d.logo === "text") {
      const fs = Math.min(box * 0.5, (box + 0.4) / (Math.max(1, d.logoText.length) * 0.72));
      logo =
        `<rect x="${n(lo - 0.6)}" y="${n(lo + box * 0.18)}" width="${n(box + 1.2)}" height="${n(box * 0.64)}" rx="0.8" fill="${d.fg}"/>` +
        `<text x="${size / 2}" y="${size / 2}" dy="0.35em" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${n(fs)}" fill="${d.bg}">${esc(d.logoText)}</text>`;
    } else {
      logo = `<image href="${esc(opts.logoHref!)}" x="${lo}" y="${lo}" width="${box}" height="${box}" preserveAspectRatio="xMidYMid meet"/>`;
    }
  }

  const code =
    `<g transform="translate(${quiet} ${quiet})">` +
    `<g fill="${d.fg}">${moduleShapes(rows, d, hole)}</g>${eyes(size, d)}${logo}</g>`;
  const inner = size + quiet * 2;

  const scale = opts.scale ?? 10;
  // Frames add a border (and a label band) around the code's own background.
  if (d.frame === "none") {
    return svgDoc(inner, inner, scale, `<rect width="${inner}" height="${inner}" fill="${d.bg}"/>${code}`);
  }
  const pad = d.frame === "badge" ? 2.5 : 1.5;
  const band = d.frame === "badge" ? 6 : 7;
  const w = inner + pad * 2;
  const h = inner + pad * 2 + band;
  const top = d.frame === "scan-top";
  const codeY = top ? pad + band : pad;
  const textY = top ? pad + band / 2 : pad + inner + band / 2;
  const textColour = d.frame === "badge" ? d.frameColor : contrastRatio("#FFFFFF", d.frameColor) >= contrastRatio("#000000", d.frameColor) ? "#FFFFFF" : "#000000";
  const fontSize = Math.min(4, (inner * 1.4) / Math.max(4, d.frameText.length));
  const body =
    d.frame === "badge"
      ? `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="4" fill="${d.bg}" stroke="${d.frameColor}" stroke-width="1"/>`
      : `<rect width="${w}" height="${h}" rx="3" fill="${d.frameColor}"/>`;
  return svgDoc(
    w,
    h,
    scale,
    body +
      `<g transform="translate(${pad} ${codeY})"><rect width="${inner}" height="${inner}" rx="1.5" fill="${d.bg}"/>${code}</g>` +
      `<text x="${n(w / 2)}" y="${n(textY)}" dy="0.36em" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${n(fontSize)}" letter-spacing="0.08em" fill="${textColour}">${esc(d.frameText)}</text>`,
  );
}

function svgDoc(w: number, h: number, scale: number, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" width="${Math.round(w * scale)}" height="${Math.round(h * scale)}" shape-rendering="geometricPrecision">${body}</svg>`;
}
