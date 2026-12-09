import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AttachmentBuilder } from "discord.js";
import { Resvg } from "@resvg/resvg-js";
import gifenc from "gifenc";
import { getGameAsset, type CoinSide } from "@kobabot/core";

/**
 * The coin flip animation: the server's coin art (the owner's upload, else KOBA's coin) tossed
 * and spun, landing on the result. Built once per coin art and side, then kept in memory.
 */
const COIN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets/games");
const SIZE = 200;
const COIN = 150;
const FRAMES = 40;
const FRAME_MS = 40;
/** How long the animation runs; the result is shown in text after this. */
export const FLIP_MS = FRAMES * FRAME_MS;
/** Discord's dark embed colour: soft coin edges are blended onto it before the GIF's 1-bit transparency. */
const MATTE = [43, 45, 49];

// gifenc is CommonJS: Node gives it to us as one default export.
const { GIFEncoder, applyPalette, quantize } = gifenc;

const cache = new Map<string, Promise<Buffer>>();

async function coinArt(guildId: string, side: CoinSide): Promise<Buffer> {
  return (await getGameAsset(guildId, "coinflip", side)) ?? (await readFile(path.join(COIN_DIR, `coin-${side}.png`)));
}

/** The coin as a still picture, for duel challenges. */
export async function coinPicture(guildId: string, side: CoinSide) {
  return new AttachmentBuilder(await coinArt(guildId, side), { name: `coin-${side}.png` });
}

/** The flip as an animated GIF attachment named flip.gif, ending on `result`. */
export async function coinFlipGif(guildId: string, result: CoinSide) {
  const [heads, tails] = await Promise.all([coinArt(guildId, "heads"), coinArt(guildId, "tails")]);
  const key = createHash("sha1").update(heads).update(tails).update(result).digest("hex");
  let gif = cache.get(key);
  if (!gif) {
    gif = Promise.resolve().then(() => renderFlip(heads, tails, result));
    gif.catch(() => cache.delete(key));
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
    cache.set(key, gif);
  }
  return new AttachmentBuilder(await gif, { name: "flip.gif" });
}

export function renderFlip(heads: Buffer, tails: Buffer, result: CoinSide): Buffer {
  const href = { heads: `data:image/png;base64,${heads.toString("base64")}`, tails: `data:image/png;base64,${tails.toString("base64")}` };
  const start: CoinSide = result === "heads" ? "tails" : "heads";
  // Whole half-turns from the starting face to the result: odd, so it lands on the other side.
  const halfTurns = 7;
  const gif = GIFEncoder();
  for (let f = 0; f < FRAMES; f++) {
    const t = f / (FRAMES - 1);
    const spin = 1 - Math.pow(1 - t, 2.2); // fast at first, slowing as it lands
    const angle = spin * halfTurns * Math.PI;
    const cos = Math.cos(angle);
    const face = Math.floor(spin * halfTurns + 0.5) % 2 === 0 ? start : result;
    const squash = Math.max(Math.abs(cos), 0.06);
    const lift = Math.sin(Math.PI * t) * 26; // up and back down
    const cx = SIZE / 2;
    const cy = SIZE / 2 + 8 - lift;
    const rim = Math.sin(angle) * 7; // the coin's edge peeking out as it turns
    const shadow = 1 - lift / 40;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <ellipse cx="${cx}" cy="${SIZE - 14}" rx="${(COIN / 2.6) * shadow}" ry="${7 * shadow}" fill="#000" opacity="0.35"/>
  <ellipse cx="${cx}" cy="${cy + rim}" rx="${COIN / 2 - 2}" ry="${(COIN / 2 - 2) * squash}" fill="#7a5a1c"/>
  <g transform="translate(${cx} ${cy}) scale(1 ${squash}) translate(${-COIN / 2} ${-COIN / 2})">
    <image width="${COIN}" height="${COIN}" href="${href[face]}" xlink:href="${href[face]}"/>
  </g>
</svg>`;
    const rgba = new Resvg(svg, { fitTo: { mode: "width", value: SIZE } }).render().pixels;
    flattenEdges(rgba);
    // 255 colours for the coin (full colour depth, no blotches), plus one see-through colour.
    const palette = quantize(rgba, 255, { format: "rgb565" });
    while (palette.length < 255) palette.push([0, 0, 0]);
    const clear = palette.push([255, 0, 255]) - 1;
    const index = applyPalette(rgba, palette, "rgb565");
    for (let p = 0; p < index.length; p++) if (rgba[p * 4 + 3] === 0) index[p] = clear;
    const last = f === FRAMES - 1;
    gif.writeFrame(index, SIZE, SIZE, {
      palette,
      delay: last ? 60_000 : FRAME_MS,
      ...(f === 0 ? { repeat: -1 } : {}),
      transparent: true,
      transparentIndex: clear,
    });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

/** GIFs have no soft edges: blend part-see-through pixels onto the embed colour, then make them solid. */
function flattenEdges(px: Uint8Array) {
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3]!;
    if (a === 0 || a === 255) continue;
    if (a < 40) {
      px[i + 3] = 0;
      continue;
    }
    const k = a / 255;
    for (let c = 0; c < 3; c++) px[i + c] = Math.round(px[i + c]! * k + MATTE[c]! * (1 - k));
    px[i + 3] = 255;
  }
}
