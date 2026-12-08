"use client";
import { KOBA_MARK, kobaMarkSvg, markBox, type MarkStyle } from "@kobabot/core/map-mark";
import { gridCells, gridLabel, type Monument } from "@kobabot/core/map-render";

const images = new Map<string, Promise<HTMLImageElement>>();
function loadImage(src: string): Promise<HTMLImageElement> {
  let p = images.get(src);
  if (!p) {
    p = new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ok(img);
      img.src = src;
    });
    images.set(src, p);
  }
  return p;
}

/**
 * The watermark, always in the same spot: the grey, see-through KOBA mark bottom right, or an
 * owner's own mark (Pro and Max) with their transparency, size and position.
 */
export async function drawWatermark(ctx: CanvasRenderingContext2D, px: number, own?: { src: string; style: MarkStyle }) {
  const style = own?.style ?? KOBA_MARK;
  const w = Math.max(24, Math.round(px * style.size));
  ctx.save();
  if (own) {
    const img = await loadImage(own.src);
    if (img.naturalWidth) {
      const k = Math.min(w / img.naturalWidth, w / img.naturalHeight);
      const iw = Math.round(img.naturalWidth * k);
      const ih = Math.round(img.naturalHeight * k);
      const b = markBox(px, iw, ih, style.position);
      ctx.globalAlpha = style.opacity;
      ctx.drawImage(img, b.x, b.y, iw, ih);
    }
  } else {
    const k = kobaMarkSvg(w, style.opacity);
    const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(k.svg)}`);
    const b = markBox(px, w, k.h, style.position);
    if (img.naturalWidth) ctx.drawImage(img, b.x, b.y, w, k.h);
  }
  ctx.restore();
}

export function drawGrid(ctx: CanvasRenderingContext2D, px: number, size: number, labels = true) {
  const cells = gridCells(size);
  const step = px / cells;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.font = `${Math.max(8, Math.round(step * 0.28))}px system-ui, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  for (let i = 0; i <= cells; i++) {
    const p = Math.round(i * step) + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, px);
    ctx.moveTo(0, p);
    ctx.lineTo(px, p);
    ctx.stroke();
  }
  if (labels) for (let r = 0; r < cells; r++) for (let c = 0; c < cells; c++) ctx.fillText(`${gridLabel(c)}${r}`, c * step + 2, r * step + step * 0.3);
  ctx.restore();
}

export function drawMonuments(ctx: CanvasRenderingContext2D, list: Monument[], px: number) {
  const r = Math.max(4, px / 110);
  ctx.save();
  ctx.font = `600 ${Math.max(9, Math.round(px / 48))}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  for (const m of list) {
    ctx.fillStyle = "rgba(20,24,28,0.85)";
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
    ctx.lineWidth = 3;
    ctx.strokeText(m.name, m.x, m.y - r - 3);
    ctx.fillText(m.name, m.x, m.y - r - 3);
  }
  ctx.restore();
}

export type MapReply = { id: number; px: number; pixels: Uint8ClampedArray; height: Float32Array; landShare: number; monuments: Monument[] };

/** Saved maps live in the browser. */
export type SavedMap = { seed: number; size: number; style: string; preset: string; name: string; thumb: string; savedAt: number };
const SAVED = "koba.maps.v1";
export const savedMaps = {
  list(): SavedMap[] {
    try {
      const v = JSON.parse(localStorage.getItem(SAVED) ?? "[]");
      return Array.isArray(v) ? v.slice(0, 100) : [];
    } catch {
      return [];
    }
  },
  save(m: SavedMap) {
    const rest = savedMaps.list().filter((x) => !(x.seed === m.seed && x.size === m.size && x.preset === m.preset));
    localStorage.setItem(SAVED, JSON.stringify([m, ...rest].slice(0, 100)));
  },
  remove(seed: number, size: number, preset: string) {
    localStorage.setItem(SAVED, JSON.stringify(savedMaps.list().filter((x) => !(x.seed === seed && x.size === size && x.preset === preset))));
  },
};
