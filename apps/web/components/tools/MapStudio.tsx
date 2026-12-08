"use client";
import { useEffect, useRef, useState } from "react";
import { MAP_STYLES, gridCells, gridLabel, type MapStyle, type Monument } from "@kobabot/core/map-render";
import { WORLD_SIZES, defaultGen, genCommands, isSeed, randomSeed, type GenValues } from "@kobabot/core/tools";
import { Icon } from "../Icon";
import { CopyButton } from "./CopyButton";

const PX = 512;
const secureRandom = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! / 2 ** 32;
};
function savedTerrain(): GenValues | null {
  try {
    const raw = localStorage.getItem("koba.terrain.v1");
    if (!raw) return null;
    const d = defaultGen();
    const s = JSON.parse(raw) as Partial<GenValues>;
    return { params: { ...d.params, ...s.params }, noise: { ...d.noise, ...s.noise }, oceanLevel: typeof s.oceanLevel === "number" ? s.oceanLevel : 0 };
  } catch {
    return null;
  }
}

export function MapStudio({ initial }: { initial: { seed?: string; size?: string; style?: string } }) {
  const [seed, setSeed] = useState(initial.seed && isSeed(initial.seed) ? Number(initial.seed) : 0);
  const [seedText, setSeedText] = useState(initial.seed ?? "");
  const [size, setSize] = useState(WORLD_SIZES.includes(Number(initial.size)) ? Number(initial.size) : 3500);
  const [style, setStyle] = useState<MapStyle>((MAP_STYLES.find((s) => s.id === initial.style)?.id ?? "ingame") as MapStyle);
  const [grid, setGrid] = useState(true);
  const [showMonuments, setShowMonuments] = useState(true);
  const [useTerrain, setUseTerrain] = useState(false);
  const [hasTerrain, setHasTerrain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [land, setLand] = useState<number | null>(null);
  const [hover, setHover] = useState<string>("");
  const [shareUrl, setShareUrl] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const heights = useRef<Float32Array | null>(null);
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);

  useEffect(() => {
    if (!initial.seed) {
      const s = randomSeed(secureRandom);
      setSeed(s);
      setSeedText(String(s));
    }
    setHasTerrain(!!savedTerrain());
    worker.current = new Worker(new URL("./map-worker.ts", import.meta.url), { type: "module" });
    return () => worker.current?.terminate();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const w = worker.current;
    if (!w || !seed) return;
    const id = ++job.current;
    setBusy(true);
    w.onmessage = (e: MessageEvent<{ id: number; px: number; pixels: Uint8ClampedArray; height: Float32Array; landShare: number; monuments: Monument[] }>) => {
      if (e.data.id !== job.current) return;
      heights.current = e.data.height;
      setLand(e.data.landShare);
      const c = canvas.current!;
      const ctx = c.getContext("2d")!;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(e.data.pixels), e.data.px, e.data.px), 0, 0);
      if (grid) drawGrid(ctx, e.data.px, size);
      if (showMonuments) drawMonuments(ctx, e.data.monuments, e.data.px);
      setBusy(false);
    };
    w.postMessage({ id, seed, size, px: PX, style, gen: (useTerrain && savedTerrain()) || defaultGen() });
    const url = new URL(window.location.href);
    url.searchParams.set("seed", String(seed));
    url.searchParams.set("size", String(size));
    url.searchParams.set("style", style);
    window.history.replaceState(null, "", url);
    setShareUrl(url.toString());
  }, [seed, size, style, grid, useTerrain, showMonuments]);

  const roll = () => {
    const s = randomSeed(secureRandom);
    setSeed(s);
    setSeedText(String(s));
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = (e.clientY - rect.top) / rect.height;
    const cells = gridCells(size);
    const col = Math.min(cells - 1, Math.floor(fx * cells));
    const row = Math.min(cells - 1, Math.floor(fy * cells));
    const h = heights.current?.[Math.floor(fy * PX) * PX + Math.floor(fx * PX)];
    setHover(`${gridLabel(col)}${row}${h !== undefined ? (h > 0 ? " · land" : " · sea") : ""}`);
  };
  const download = () => {
    const a = document.createElement("a");
    a.href = canvas.current!.toDataURL("image/png");
    a.download = `koba-map-${seed}-${size}-${style}.png`;
    a.click();
  };
  const terrain = useTerrain ? savedTerrain() : null;
  const commands = terrain ? genCommands(terrain) : [];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="card space-y-2 p-2 sm:p-3">
        <div className="relative">
          <canvas ref={canvas} width={PX} height={PX} onPointerMove={onMove} onPointerLeave={() => setHover("")} className="block aspect-square w-full rounded-xl bg-[#173456]" aria-label={`Map preview for seed ${seed}, ${size / 1000}k`} />
          {busy ? <span className="absolute top-2 right-2 rounded-full bg-black/60 px-3 py-1 text-xs">Drawing…</span> : null}
          {hover ? <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold">{hover}</span> : null}
        </div>
        <p className="flex gap-2 px-1 text-xs text-muted">
          <Icon name="warning" size={14} className="mt-0.5 shrink-0 text-koba-gold" />
          Drawn by KOBA&apos;s own generator. It shows the style of a seed and what each setting does. It won&apos;t match the exact map the game makes, and monument spots are examples.
        </p>
      </section>
      <aside className="space-y-3">
        <section className="card space-y-3">
          <label className="block text-sm font-semibold">
            Seed
            <span className="mt-1.5 flex gap-2">
              <input
                value={seedText}
                inputMode="numeric"
                onChange={(e) => {
                  setSeedText(e.target.value);
                  if (isSeed(e.target.value)) setSeed(Number(e.target.value));
                }}
                className="field tabular-nums"
              />
              <button type="button" onClick={roll} className="btn-primary shrink-0" aria-label="Random seed">
                <Icon name="shuffle" size={18} />
              </button>
            </span>
          </label>
          <div>
            <p className="text-sm font-semibold">World size</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {WORLD_SIZES.map((w) => (
                <button key={w} type="button" onClick={() => setSize(w)} aria-pressed={size === w} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${size === w ? "border-koba-red text-koba-red" : "border-line"}`}>
                  {w / 1000}k
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-semibold">Style</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {MAP_STYLES.map((s) => (
                <button key={s.id} type="button" onClick={() => setStyle(s.id)} aria-pressed={style === s.id} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${style === s.id ? "border-koba-red text-koba-red" : "border-line"}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} className="size-4 accent-koba-red" /> Grid
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showMonuments} onChange={(e) => setShowMonuments(e.target.checked)} className="size-4 accent-koba-red" /> Monuments (example spots)
          </label>
          <label className={`flex items-center gap-2 text-sm ${hasTerrain ? "" : "text-muted"}`}>
            <input type="checkbox" disabled={!hasTerrain} checked={useTerrain} onChange={(e) => setUseTerrain(e.target.checked)} className="size-4 accent-koba-red" /> Use my terrain settings
          </label>
          <a href="/tools/terrain" className="text-xs text-koba-red underline">
            {hasTerrain ? "Edit terrain settings" : "Set up terrain settings"}
          </a>
          {land !== null ? <p className="text-xs text-muted">About {Math.round(land * 100)}% land.</p> : null}
        </section>
        <section className="card space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={download} className="btn-primary inline-flex items-center gap-2">
              <Icon name="download" size={18} /> PNG
            </button>
            <CopyButton text={shareUrl} label="Share link" className="btn-ghost" />
            <CopyButton text={[`Seed ${seed}`, `World size ${size}`, ...commands].join("\n")} label="Copy settings" className="btn-ghost" />
          </div>
          <p className="text-xs text-muted">Set the seed and size under Map settings in your host&apos;s panel. Terrain commands go in Custom Boot Commands.</p>
        </section>
      </aside>
    </div>
  );
}

function drawGrid(ctx: CanvasRenderingContext2D, px: number, size: number) {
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
  for (let r = 0; r < cells; r++) for (let c = 0; c < cells; c++) ctx.fillText(`${gridLabel(c)}${r}`, c * step + 2, r * step + step * 0.3);
  ctx.restore();
}

function drawMonuments(ctx: CanvasRenderingContext2D, list: Monument[], px: number) {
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
