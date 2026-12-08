import sharp from "sharp";
import { MAP_STYLES, generateMap, gridCells, paintMap, watermarkSpot, type MapStyle } from "./map-render";
import { presetGen } from "./map-tools";

/**
 * A KOBA Maps picture as PNG, made on the server (for the public map API and Discord posts).
 * KOBA's own generator, with the grid and the KOBA mark in the corner with the least land.
 */
export async function renderMapPng(opts: { seed: number; size: number; px: number; style?: MapStyle; preset?: string; grid?: boolean }) {
  const style = MAP_STYLES.some((s) => s.id === opts.style) ? opts.style! : "ingame";
  const m = generateMap({ seed: opts.seed, size: opts.size, px: opts.px, gen: presetGen(opts.preset ?? "default") });
  const px = opts.px;
  const fs = Math.max(9, Math.round(px / 30));
  const w = Math.round(fs * 3.4);
  const h = Math.round(fs * 1.4);
  const spot = watermarkSpot(m, w, h);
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
  overlay += `<text x="${spot.x + w}" y="${spot.y + h * 0.78}" text-anchor="end" font-family="sans-serif" font-weight="800" font-size="${fs}" fill="#fff" fill-opacity="${spot.overLand ? 0.45 : 0.7}">KOBA</text>`;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}">${overlay}</svg>`);
  const png = await sharp(Buffer.from(paintMap(m, style)), { raw: { width: px, height: px, channels: 4 } })
    .composite([{ input: svg, left: 0, top: 0 }])
    .png({ compressionLevel: 8 })
    .toBuffer();
  return { png, landShare: m.landShare, monuments: m.monuments, gridCells: gridCells(opts.size) };
}
