/**
 * In-game styled text for Rust Console Edition: rich-text colour tags per letter for gradients,
 * plus <b>, <i> and <size>. No database here, so the dashboard's live preview can use it.
 *
 * Example output: <b><#4DFF00>W<#5AED00>e<#66DB00>l…</b>
 * The tag shapes match what RCE servers already show (koba's example). The exact longest message
 * a server takes still needs checking on KOBA's test server, so the limit is a setting here.
 */

/** Longest message we let through before warning. Adjust once checked on a live RCE server. */
export const INGAME_MAX_CHARS = 512;

export interface TextStyle {
  /** Two to six hex colours, e.g. ["#4DFF00", "#FF0000"]. One colour = solid. */
  stops: string[];
  bold?: boolean;
  italic?: boolean;
  /** Font size; leave out for the game default. */
  size?: number;
  /** Colour each letter (smooth) or each word (much shorter output). */
  per?: "letter" | "word";
}

export const GRADIENT_PRESETS: { name: string; stops: string[] }[] = [
  { name: "KOBA", stops: ["#FF4B3E", "#F80801", "#8F0600"] },
  { name: "Toxic", stops: ["#4DFF00", "#FF0000"] },
  { name: "Gold", stops: ["#FFF3A6", "#FFC531", "#FF8A00"] },
  { name: "Ice", stops: ["#E0F7FF", "#3EC6FF", "#1D3A9E"] },
  { name: "Sunset", stops: ["#FFC531", "#FF3B2E", "#7B2FF7"] },
  { name: "Rainbow", stops: ["#FF0000", "#FF8A00", "#FFE600", "#2FD16B", "#3EC6FF", "#7B2FF7"] },
];

const HEX = /^#?([0-9a-f]{6})$/i;

export function parseHex(c: string): [number, number, number] | null {
  const m = HEX.exec(c.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

/** The colour at t (0–1) along the stops. */
export function colourAt(stops: string[], t: number): string {
  const rgb = stops.map(parseHex).filter((x): x is [number, number, number] => !!x);
  if (rgb.length === 0) return "#FFFFFF";
  if (rgb.length === 1) return toHex(rgb[0]!);
  const pos = Math.min(1, Math.max(0, t)) * (rgb.length - 1);
  const i = Math.min(rgb.length - 2, Math.floor(pos));
  const f = pos - i;
  const a = rgb[i]!;
  const b = rgb[i + 1]!;
  return toHex(a.map((v, k) => v + (b[k]! - v) * f));
}

/** Removes any tags a player or owner typed, so only ours end up in the message. */
export function stripTags(s: string): string {
  return s.replace(/<\/?(?:b|i|size(?:=\d+)?|color(?:=[^>]*)?|#[0-9a-f]{3,8})>/gi, "");
}

/** Builds the styled message. Spaces are kept but not coloured, which keeps it shorter. */
export function styleText(text: string, style: TextStyle): string {
  const clean = stripTags(text).replace(/[\r\n]+/g, " ");
  const stops = style.stops.length ? style.stops : ["#FFFFFF"];
  let body = "";
  if (stops.length === 1) {
    body = `<${colourAt(stops, 0)}>${clean}`;
  } else if (style.per === "word") {
    const words = clean.split(/(\s+)/);
    const count = words.filter((w) => w.trim()).length;
    let n = 0;
    for (const w of words) {
      if (!w.trim()) body += w;
      else body += `<${colourAt(stops, count <= 1 ? 0 : n++ / (count - 1))}>${w}`;
    }
  } else {
    // A placeholder such as {PlayerName} stays whole, in one colour, so it still gets filled in.
    const chars = clean.match(/\{[A-Za-z]+(?::[^{}]{1,40})?\}|[\s\S]/gu) ?? [];
    const visible = chars.filter((c) => c.trim()).length;
    let n = 0;
    let last = "";
    for (const c of chars) {
      if (!c.trim()) {
        body += c;
        continue;
      }
      const col = colourAt(stops, visible <= 1 ? 0 : n++ / (visible - 1));
      // Same colour as the letter before (e.g. a slow gradient): no new tag needed.
      body += col === last ? c : `<${col}>${c}`;
      last = col;
    }
  }
  if (style.size) body = `<size=${Math.min(60, Math.max(8, Math.round(style.size)))}>${body}</size>`;
  if (style.italic) body = `<i>${body}</i>`;
  if (style.bold) body = `<b>${body}</b>`;
  return body;
}

/** What a player sees: the text without tags. */
export function visibleText(styled: string): string {
  return stripTags(styled);
}

/** Splits a styled message into coloured runs, for the dashboard preview. */
export function previewRuns(styled: string): { text: string; colour: string; bold: boolean; italic: boolean; size: number | null }[] {
  const runs: { text: string; colour: string; bold: boolean; italic: boolean; size: number | null }[] = [];
  let colour = "#FFFFFF";
  let bold = false;
  let italic = false;
  let size: number | null = null;
  for (const part of styled.split(/(<[^>]+>)/)) {
    if (!part) continue;
    const tag = /^<(\/?)(b|i|size(?:=(\d+))?|#([0-9a-f]{6})|color=#?([0-9a-f]{6}))>$/i.exec(part);
    if (tag) {
      const close = tag[1] === "/";
      const name = tag[2]!.toLowerCase();
      if (name === "b") bold = !close;
      else if (name === "i") italic = !close;
      else if (name.startsWith("size")) size = close ? null : Number(tag[3]);
      else if (tag[4] || tag[5]) colour = `#${(tag[4] ?? tag[5])!.toUpperCase()}`;
      continue;
    }
    runs.push({ text: part, colour, bold, italic, size });
  }
  return runs;
}

/** Length problems, for a warning before saving or sending. */
export function lengthCheck(styled: string, max = INGAME_MAX_CHARS): { length: number; over: boolean; hint: string | null } {
  const length = styled.length;
  if (length <= max) return { length, over: false, hint: null };
  return { length, over: true, hint: `This is ${length} characters with colour tags, over the ${max} the game takes. Shorten the text, use fewer colours, or colour by word.` };
}
