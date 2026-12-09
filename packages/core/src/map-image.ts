import sharp from "sharp";
import { KOBA_MARK, kobaMarkSvg, markBox, type MarkStyle } from "./map-mark";
import { MAP_STYLES, generateMap, gridCells, paintMap, type MapStyle, type Monument } from "./map-render";
import { presetGen } from "./map-tools";

/**
 * A KOBA Maps picture as PNG, made on the server (for the public map API and Discord posts).
 * KOBA's own generator, with the grid and a watermark: the grey KOBA mark bottom right, or an
 * owner's own mark (paid plans) with their transparency, size and position.
 */
export async function renderMapPng(opts: { seed: number; size: number; px: number; style?: MapStyle; preset?: string; grid?: boolean; mark?: { png: Buffer; style: MarkStyle }; wanted?: string[]; markers?: boolean }) {
  const style = MAP_STYLES.some((s) => s.id === opts.style) ? opts.style! : "ingame";
  const m = generateMap({ seed: opts.seed, size: opts.size, px: opts.px, gen: presetGen(opts.preset ?? "default"), wanted: opts.wanted });
  const px = opts.px;
  let overlay = "";
  if (opts.grid !== false) {
    const cells = gridCells(opts.size);
    const step = px / cells;
    for (let i = 0; i <= cells; i++) {
      const p = Math.round(i * step) + 0.5;
      overlay += `<line x1="${p}" y1="0" x2="${p}" y2="${px}"/><line x1="0" y1="${p}" x2="${px}" y2="${p}"/>`;
    }
    overlay = `<g stroke="#fff" stroke-opacity="0.14" stroke-width="1">${overlay}</g>`;
  }
  if (opts.markers) overlay += monumentMarkers(m.monuments, px);
  const layers = [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}">${overlay}</svg>`), left: 0, top: 0 }];
  layers.push(await markLayer(px, opts.mark));
  const png = await sharp(Buffer.from(paintMap(m, style)), { raw: { width: px, height: px, channels: 4 } })
    .composite(layers)
    .png({ compressionLevel: 8 })
    .toBuffer();
  return { png, landShare: m.landShare, monuments: m.monuments, gridCells: gridCells(opts.size) };
}

async function markLayer(px: number, mark?: { png: Buffer; style: MarkStyle }) {
  const style = mark?.style ?? KOBA_MARK;
  const w = Math.max(24, Math.round(px * style.size));
  if (!mark) {
    const k = kobaMarkSvg(w);
    const box = markBox(px, w, k.h, style.position);
    return { input: Buffer.from(k.svg), left: box.x, top: box.y };
  }
  const img = await sharp(mark.png).resize({ width: w, height: w, fit: "inside" }).ensureAlpha(1).png().toBuffer({ resolveWithObject: true });
  // ensureAlpha only fills a missing channel, so scale existing transparency too.
  const faded = await sharp(img.data).composite([{ input: Buffer.from([255, 255, 255, Math.round(style.opacity * 255)]), raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: "dest-in" }]).png().toBuffer();
  const box = markBox(px, img.info.width, img.info.height, style.position);
  return { input: faded, left: box.x, top: box.y };
}

/** Monument markers as SVG shapes, the same as the browser draws them: circle on land, diamond offshore, triangle for caves. No text (server fonts vary). */
export function monumentMarkers(list: Monument[], px: number) {
  const r = Math.max(4, px / 100);
  const sw = Math.max(1.5, px / 600).toFixed(1);
  const f = (n: number) => n.toFixed(1);
  return list
    .map((m) => {
      const fill = m.kind === "offshore" ? "#0e2840" : m.kind === "cave" ? "#302414" : "#14181c";
      const attrs = `fill="${fill}" fill-opacity="0.92" stroke="#fff" stroke-width="${sw}"`;
      if (m.kind === "offshore") {
        const d = r * 1.25;
        return `<path d="M${f(m.x)} ${f(m.y - d)}L${f(m.x + d)} ${f(m.y)}L${f(m.x)} ${f(m.y + d)}L${f(m.x - d)} ${f(m.y)}Z" ${attrs}/>`;
      }
      if (m.kind === "cave") return `<path d="M${f(m.x)} ${f(m.y - r * 1.2)}L${f(m.x + r * 1.15)} ${f(m.y + r * 0.9)}L${f(m.x - r * 1.15)} ${f(m.y + r * 0.9)}Z" ${attrs}/>`;
      return `<circle cx="${f(m.x)}" cy="${f(m.y)}" r="${f(r)}" ${attrs}/>`;
    })
    .join("");
}
