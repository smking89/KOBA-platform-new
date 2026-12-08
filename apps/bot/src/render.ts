import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { cardRank, cardSuit, itemImageUrls, SLOT_SYMBOLS } from "@kobabot/core";

/**
 * Pictures for the card and slot games, drawn as SVG and turned into PNG. The font ships with
 * the bot (DejaVu Sans Bold, free licence) so pictures look the same on any host.
 */
const FONT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets/fonts/DejaVuSans-Bold.ttf");
const RED = "#D61F26";
const INK = "#111111";

function toPng(svg: string, width: number): Buffer {
  return new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { fontFiles: [FONT], loadSystemFonts: false, defaultFontFamily: "DejaVu Sans" } })
    .render()
    .asPng();
}

/** Suit shapes on a 100×100 box. */
const SUIT_PATHS: Record<string, string> = {
  H: '<path d="M50 90C20 66 5 49 5 31 5 16 17 6 30 6c10 0 17 6 20 13 3-7 10-13 20-13 13 0 25 10 25 25 0 18-15 35-45 59Z"/>',
  D: '<path d="M50 4 88 50 50 96 12 50Z"/>',
  S: '<path d="M50 4C35 25 8 40 8 60c0 14 11 22 22 22 8 0 14-4 17-9-1 9-5 17-11 22h28c-6-5-10-13-11-22 3 5 9 9 17 9 11 0 22-8 22-22C92 40 65 25 50 4Z"/>',
  C: '<circle cx="50" cy="28" r="19"/><circle cx="27" cy="58" r="19"/><circle cx="73" cy="58" r="19"/><path d="M45 55c0 18-4 30-11 40h32c-7-10-11-22-11-40Z"/>',
};

const W = 112;
const H = 156;

/** A PNG as an SVG image source. */
export const pngData = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

function cardSvg(card: string | null, x: number, y: number, back?: string): string {
  if (!card && back) {
    // The server owner's own card back.
    return `<g transform="translate(${x} ${y})"><clipPath id="cb${x}${y}"><rect width="${W}" height="${H}" rx="12"/></clipPath><image width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" href="${back}" clip-path="url(#cb${x}${y})"/></g>`;
  }
  if (!card) {
    // Face down: KOBA red back with a thin inner border.
    return `<g transform="translate(${x} ${y})"><rect width="${W}" height="${H}" rx="12" fill="${RED}"/><rect x="8" y="8" width="${W - 16}" height="${H - 16}" rx="8" fill="none" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="3"/><text x="${W / 2}" y="${H / 2 + 16}" text-anchor="middle" font-size="44" fill="#FFFFFF">K</text></g>`;
  }
  const rank = cardRank(card);
  const suit = cardSuit(card);
  const color = suit === "H" || suit === "D" ? RED : INK;
  const pip = SUIT_PATHS[suit] ?? "";
  return `<g transform="translate(${x} ${y})">
    <rect width="${W}" height="${H}" rx="12" fill="#FFFFFF"/>
    <text x="12" y="38" font-size="${rank === "10" ? 28 : 32}" fill="${color}">${rank}</text>
    <g transform="translate(14 46) scale(0.22)" fill="${color}">${pip}</g>
    <g transform="translate(${W / 2 - 30} ${H / 2 - 18}) scale(0.6)" fill="${color}">${pip}</g>
  </g>`;
}

/** The blackjack table: dealer on top, player below, each with their total. */
export function renderBlackjack(opts: { dealer: string[]; dealerHidden: number; dealerTotal: number; player: string[]; playerTotal: number }, cardBack?: string): Buffer {
  const dealer: (string | null)[] = [...opts.dealer, ...Array.from({ length: opts.dealerHidden }, () => null)];
  const cols = Math.max(dealer.length, opts.player.length, 4);
  const gap = 14;
  const width = 40 + cols * W + (cols - 1) * gap + 150;
  const row = (cards: (string | null)[], y: number) => cards.map((c, n) => cardSvg(c, 40 + n * (W + gap), y, cardBack)).join("");
  const label = (text: string, total: string, y: number) =>
    `<text x="${width - 130}" y="${y + 60}" font-size="20" fill="#9A9A9A">${text}</text><text x="${width - 130}" y="${y + 104}" font-size="44" fill="#FFFFFF">${total}</text>`;
  const height = 2 * H + 90;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" rx="18" fill="#0B0B0B"/>
    ${row(dealer, 30)}${label("DEALER", opts.dealerHidden ? `${opts.dealerTotal}+` : String(opts.dealerTotal), 30)}
    ${row(opts.player, H + 60)}${label("YOU", String(opts.playerTotal), H + 60)}
  </svg>`;
  return toPng(svg, Math.min(width, 900));
}

/** Rust item pictures for the reels, fetched from the CDN once and kept in memory, never saved. */
const imageCache = new Map<string, string | null>();

async function itemPicture(shortname: string): Promise<string | null> {
  if (imageCache.has(shortname)) return imageCache.get(shortname)!;
  let data: string | null = null;
  for (const url of itemImageUrls(shortname)) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        data = `data:${res.headers.get("content-type") ?? "image/png"};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
        break;
      }
    } catch {
      // next CDN
    }
  }
  // Only remember successes, so a CDN hiccup doesn't stick.
  if (data) imageCache.set(shortname, data);
  return data;
}

/** Three reels side by side. Winning reels get a white outline. `own` holds the server's own symbol pictures. */
export async function renderSlots(reels: string[], winning: boolean[], own: Map<string, string> = new Map()): Promise<Buffer> {
  const S = 180;
  const gap = 16;
  const width = 3 * S + 2 * gap + 40;
  const parts = await Promise.all(
    reels.map(async (shortname, n) => {
      const x = 20 + n * (S + gap);
      const sym = SLOT_SYMBOLS.find((s) => s.shortname === shortname);
      const pic = own.get(shortname) ?? (await itemPicture(shortname));
      const inner = pic
        ? `<image x="${x + 20}" y="40" width="${S - 40}" height="${S - 40}" href="${pic}"/>`
        : `<text x="${x + S / 2}" y="${20 + S / 2 + 8}" text-anchor="middle" font-size="18" fill="#FFFFFF">${sym?.name ?? shortname}</text>`;
      const frame = winning[n] ? `stroke="#FFFFFF" stroke-width="4"` : `stroke="#2A2A2A" stroke-width="2"`;
      return `<rect x="${x}" y="20" width="${S}" height="${S}" rx="16" fill="#161616" ${frame}/>${inner}`;
    }),
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${S + 40}"><rect width="100%" height="100%" rx="18" fill="#0B0B0B"/>${parts.join("")}</svg>`;
  return toPng(svg, width);
}

const multLabel = (mult: number) => `${mult / 100}x`;

/** The wheel's segments in a row with their chance; the one it landed on is outlined in white. */
export function renderWheel(segments: readonly { mult: number; weight: number }[], landed: number): Buffer {
  const S = 96;
  const gap = 10;
  const width = 20 * 2 + segments.length * S + (segments.length - 1) * gap;
  const total = segments.reduce((n, s) => n + s.weight, 0);
  const cells = segments
    .map((s, n) => {
      const x = 20 + n * (S + gap);
      const hit = n === landed;
      const fill = hit ? RED : "#161616";
      const stroke = hit ? `stroke="#FFFFFF" stroke-width="4"` : `stroke="#2A2A2A" stroke-width="2"`;
      return `<rect x="${x}" y="20" width="${S}" height="${S}" rx="14" fill="${fill}" ${stroke}/>
        <text x="${x + S / 2}" y="${20 + S / 2 + 6}" text-anchor="middle" font-size="26" fill="#FFFFFF">${multLabel(s.mult)}</text>
        <text x="${x + S / 2}" y="${20 + S - 12}" text-anchor="middle" font-size="13" fill="${hit ? "#FFFFFF" : "#8A8A8A"}">${Math.round((s.weight / total) * 100)}%</text>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${S + 40}"><rect width="100%" height="100%" rx="18" fill="#0B0B0B"/>${cells}</svg>`;
  return toPng(svg, width);
}

/** The roulette ball: the number on its colour. */
export function renderRoulette(number: number, color: "red" | "black" | "green"): Buffer {
  const fill = color === "red" ? RED : color === "green" ? "#1E8A3E" : "#1A1A1A";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><rect width="100%" height="100%" rx="18" fill="#0B0B0B"/>
    <circle cx="110" cy="110" r="88" fill="${fill}" stroke="#FFFFFF" stroke-width="6"/>
    <text x="110" y="132" text-anchor="middle" font-size="68" fill="#FFFFFF">${number}</text></svg>`;
  return toPng(svg, 220);
}

/** The plinko board with the ball's path and the bucket it fell in. */
export function renderPlinko(path: number[], mults: readonly number[], bucket: number): Buffer {
  const rows = path.length;
  const dx = 64;
  const dy = 46;
  const width = (rows + 1) * dx + 40;
  const cx = width / 2;
  let pegs = "";
  for (let r = 0; r < rows; r++) for (let k = 0; k <= r + 1; k++) pegs += `<circle cx="${cx + (k - (r + 1) / 2) * dx}" cy="${40 + r * dy}" r="5" fill="#5A5A5A"/>`;
  // The ball starts above the top and moves half a gap left or right at each row.
  const pts: string[] = [`${cx},${10}`];
  let pos = 0;
  for (let r = 0; r < rows; r++) {
    pos += path[r]! ? 0.5 : -0.5;
    pts.push(`${cx + pos * dx},${40 + r * dy + dy / 2}`);
  }
  const by = 40 + rows * dy;
  const buckets = mults
    .map((m, k) => {
      const x = cx + (k - rows / 2) * dx - dx / 2 + 4;
      const hit = k === bucket;
      return `<rect x="${x}" y="${by}" width="${dx - 8}" height="40" rx="8" fill="${hit ? RED : "#161616"}" ${hit ? 'stroke="#FFFFFF" stroke-width="3"' : ""}/>
        <text x="${x + (dx - 8) / 2}" y="${by + 27}" text-anchor="middle" font-size="16" fill="#FFFFFF">${multLabel(m)}</text>`;
    })
    .join("");
  const last = pts[pts.length - 1]!.split(",");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${by + 60}"><rect width="100%" height="100%" rx="18" fill="#0B0B0B"/>
    ${pegs}<polyline points="${pts.join(" ")}" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round" stroke-opacity="0.85"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="11" fill="${RED}" stroke="#FFFFFF" stroke-width="3"/>${buckets}</svg>`;
  return toPng(svg, Math.min(width, 700));
}
