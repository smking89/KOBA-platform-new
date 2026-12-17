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
    const k = kobaMarkSvg(w);
    const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(k.svg)}`);
    const b = markBox(px, w, k.h, style.position);
    if (img.naturalWidth) ctx.drawImage(img, b.x, b.y, w, k.h);
  }
  ctx.restore();
}

/** The grid square a pixel falls in, like "D12" (same naming as drawGrid's labels). */
export function gridSquare(x: number, y: number, px: number, size: number) {
  const step = px / gridCells(size);
  return `${gridLabel(Math.floor(x / step))}${Math.floor(y / step)}`;
}

/** Grid lines, and each square's name (A0, B12...) in its top-left corner, like the in-game map. */
export function drawGrid(ctx: CanvasRenderingContext2D, px: number, size: number, labels = true) {
  const cells = gridCells(size);
  const step = px / cells;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = Math.max(1, px / 1024);
  for (let i = 0; i <= cells; i++) {
    const p = Math.round(i * step) + 0.5;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, px);
    ctx.moveTo(0, p);
    ctx.lineTo(px, p);
    ctx.stroke();
  }
  if (labels) {
    // As big as fits "AB29" inside a square, with a soft dark edge so it reads on snow too.
    const font = Math.max(7, Math.floor(step * 0.34));
    ctx.font = `600 ${font}px system-ui, sans-serif`;
    ctx.textBaseline = "top";
    ctx.lineWidth = Math.max(1.5, font / 5);
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    const pad = Math.max(1.5, step * 0.06);
    for (let r = 0; r < cells; r++) for (let c = 0; c < cells; c++) {
      const t = `${gridLabel(c)}${r}`;
      ctx.strokeText(t, c * step + pad, r * step + pad);
      ctx.fillText(t, c * step + pad, r * step + pad);
    }
  }
  ctx.restore();
}

type Box = { x: number; y: number; w: number; h: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Marker shapes: circle = monument on land or shore, diamond = offshore (oil rigs, labs, cargo), triangle = cave.
 * Names are placed around their marker (above, below, right, left, then corners) where they don't cover another name
 * or marker. A name with no free spot is left off the picture; returns the monuments whose name was drawn. labels can
 * be a filter, to name only some monuments.
 */
export function drawMonuments(ctx: CanvasRenderingContext2D, list: Monument[], px: number, labels: boolean | ((m: Monument) => boolean) = true): Set<Monument> {
  const r = Math.max(4, px / 100);
  const font = Math.max(9, Math.round(px / 46));
  const shown = new Set<Monument>();
  ctx.save();
  for (const m of list) {
    ctx.fillStyle = m.kind === "offshore" ? "rgba(14,40,64,0.92)" : m.kind === "cave" ? "rgba(48,36,20,0.92)" : "rgba(20,24,28,0.88)";
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = Math.max(1.5, px / 600);
    ctx.beginPath();
    if (m.kind === "offshore") {
      ctx.moveTo(m.x, m.y - r * 1.25);
      ctx.lineTo(m.x + r * 1.25, m.y);
      ctx.lineTo(m.x, m.y + r * 1.25);
      ctx.lineTo(m.x - r * 1.25, m.y);
      ctx.closePath();
    } else if (m.kind === "cave") {
      ctx.moveTo(m.x, m.y - r * 1.2);
      ctx.lineTo(m.x + r * 1.15, m.y + r * 0.9);
      ctx.lineTo(m.x - r * 1.15, m.y + r * 0.9);
      ctx.closePath();
    } else ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (labels) {
    ctx.font = `600 ${font}px system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const taken: Box[] = list.map((m) => ({ x: m.x - r * 1.3, y: m.y - r * 1.3, w: r * 2.6, h: r * 2.6 }));
    const gap = r * 1.4 + 2;
    const h = font * 1.15;
    for (const m of list) {
      if (typeof labels === "function" && !labels(m)) continue;
      const w = ctx.measureText(m.name).width + 4;
      const spots: Box[] = [
        { x: m.x - w / 2, y: m.y - gap - h, w, h }, // above
        { x: m.x - w / 2, y: m.y + gap, w, h }, // below
        { x: m.x + gap, y: m.y - h / 2, w, h }, // right
        { x: m.x - gap - w, y: m.y - h / 2, w, h }, // left
        { x: m.x + gap * 0.6, y: m.y - gap - h * 0.8, w, h },
        { x: m.x - gap * 0.6 - w, y: m.y - gap - h * 0.8, w, h },
        { x: m.x + gap * 0.6, y: m.y + gap * 0.8, w, h },
        { x: m.x - gap * 0.6 - w, y: m.y + gap * 0.8, w, h },
      ];
      const spot = spots.find((b) => b.x >= 1 && b.y >= 1 && b.x + b.w <= px - 1 && b.y + b.h <= px - 1 && !taken.some((t) => overlaps(t, b)));
      if (!spot) continue;
      taken.push(spot);
      shown.add(m);
      ctx.fillStyle = "rgba(255,255,255,0.97)";
      ctx.strokeStyle = "rgba(0,0,0,0.8)";
      ctx.lineWidth = Math.max(3, font / 4);
      ctx.strokeText(m.name, spot.x + 2, spot.y + h / 2);
      ctx.fillText(m.name, spot.x + 2, spot.y + h / 2);
    }
  }
  ctx.restore();
  return shown;
}

export type MapReply = { id: number; px: number; pixels: Uint8ClampedArray; height: Float32Array; landShare: number; monuments: Monument[]; error?: string };

/** Saved maps live in the browser. */
/**
 * A map saved in this browser. When it was synced from a connected server, `server` is that server's id and
 * `monuments` the monuments read from its console, so opening it again shows the same monuments. Maps saved from
 * the map builder keep their description in `prompt` (and the picked monuments in `monuments`) and reopen there.
 */
export type SavedMap = { seed: number; size: number; style: string; preset: string; name: string; thumb: string; savedAt: number; server?: string; serverName?: string; monuments?: string[]; prompt?: string };

/** Where a saved map opens: the map builder or the single map page, synced to its server when it has one. */
export function savedMapHref(m: SavedMap): string {
  if (m.prompt !== undefined) {
    const b = new URLSearchParams({ prompt: m.prompt, seed: String(m.seed), size: String(m.size) });
    if (m.server) b.set("server", m.server);
    else if (m.monuments?.length) b.set("want", m.monuments.join("|"));
    return `/maps/builder?${b}`;
  }
  const q = new URLSearchParams({ seed: String(m.seed), size: String(m.size), style: m.style });
  if (m.preset !== "default") q.set("preset", m.preset);
  if (m.server) q.set("server", m.server);
  return `/maps?${q}`;
}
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

/** The big monuments named when a map shows only the main names (koba's list). */
export const MAJOR_MONUMENTS = new Set([
  "Launch Site", "Airfield", "Military Tunnel", "Oil Rig", "Large Oil Rig", "Outpost", "Bandit Camp", "Train Yard",
  "Water Treatment Plant", "Power Plant", "Dome", "Underwater Lab", "Arctic Research Base",
]);
