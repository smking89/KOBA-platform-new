"use client";
import { gridCells, gridLabel, watermarkSpot, type Monument } from "@kobabot/core/map-render";

let flame: HTMLImageElement | null = null;
function flameImage(): Promise<HTMLImageElement> {
  if (flame?.complete) return Promise.resolve(flame);
  return new Promise((ok) => {
    const img = flame ?? new Image();
    flame = img;
    img.onload = () => ok(img);
    img.onerror = () => ok(img);
    if (!img.src) img.src = "/logo-icon.png";
  });
}

/**
 * The KOBA mark: in the corner with the least land (open sea where there is some), and see-through,
 * so the map always shows through it.
 */
export async function drawWatermark(ctx: CanvasRenderingContext2D, height: Float32Array, px: number) {
  const fs = Math.max(9, Math.round(px / 34));
  const w = Math.round(fs * 4.6);
  const h = Math.round(fs * 1.5);
  const spot = watermarkSpot({ px, height }, w, h);
  const img = await flameImage();
  ctx.save();
  ctx.globalAlpha = spot.overLand ? 0.45 : 0.7;
  if (img.naturalWidth) ctx.drawImage(img, spot.x, spot.y + (h - fs * 1.2) / 2, fs * 1.2, fs * 1.2);
  ctx.font = `800 ${fs}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText("KOBA", spot.x + fs * 1.35, spot.y + h / 2 + 1);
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
