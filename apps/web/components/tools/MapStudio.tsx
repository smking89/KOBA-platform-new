"use client";
import { useEffect, useRef, useState } from "react";
import { MAP_STYLES, gridCells, gridLabel, type MapStyle } from "@kobabot/core/map-render";
import { MAP_PRESETS, presetGen } from "@kobabot/core/map-tools";
import { type MapReply, drawGrid, drawMonuments, drawWatermark, savedMaps } from "../maps/draw";
import { WORLD_SIZES, defaultGen, genCommands, isSeed, randomSeed, type GenValues } from "@kobabot/core/tools";
import { Icon } from "../Icon";
import { LiveMapCallout } from "../maps/LiveMapCallout";
import { CopyButton } from "./CopyButton";
import { Select } from "@/components/Select";
import type { SyncedServer } from "@/lib/map-servers";

export type { SyncedServer };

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

export function MapStudio({ initial, synced, servers = [] }: { initial: { seed?: string; size?: string; style?: string; preset?: string }; synced?: SyncedServer | null; servers?: SyncedServer[] }) {
  const [seed, setSeed] = useState(initial.seed && isSeed(initial.seed) ? Number(initial.seed) : 0);
  const [seedText, setSeedText] = useState(initial.seed ?? "");
  const [size, setSize] = useState(WORLD_SIZES.includes(Number(initial.size)) ? Number(initial.size) : 3500);
  const [style, setStyle] = useState<MapStyle>((MAP_STYLES.find((s) => s.id === initial.style)?.id ?? "ingame") as MapStyle);
  const [grid, setGrid] = useState(true);
  const [showMonuments, setShowMonuments] = useState(true);
  const [useTerrain, setUseTerrain] = useState(false);
  const [preset, setPreset] = useState(MAP_PRESETS.some((p) => p.id === initial.preset) ? initial.preset! : "default");
  const [savedNote, setSavedNote] = useState("");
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
    w.onmessage = async (e: MessageEvent<MapReply>) => {
      if (e.data.id !== job.current) return;
      if (e.data.error) return setBusy(false);
      heights.current = e.data.height;
      setLand(e.data.landShare);
      const c = canvas.current!;
      const ctx = c.getContext("2d")!;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(e.data.pixels), e.data.px, e.data.px), 0, 0);
      if (grid) drawGrid(ctx, e.data.px, size);
      if (showMonuments) drawMonuments(ctx, e.data.monuments, e.data.px);
      await drawWatermark(ctx, e.data.px);
      setBusy(false);
    };
    // On the synced server's own seed and size, mark only the monuments that really spawned there.
    const own = synced && synced.monuments.length && synced.seed === seed && synced.size === size;
    w.postMessage({ id, seed, size, px: PX, style, gen: (useTerrain && savedTerrain()) || presetGen(preset), wanted: own ? synced.monuments : undefined });
    const url = new URL(window.location.href);
    url.searchParams.set("seed", String(seed));
    url.searchParams.set("size", String(size));
    url.searchParams.set("style", style);
    if (preset !== "default") url.searchParams.set("preset", preset);
    else url.searchParams.delete("preset");
    window.history.replaceState(null, "", url);
    setShareUrl(url.toString());
      // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, size, style, grid, useTerrain, showMonuments, preset]);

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
  const save = () => {
    const thumb = document.createElement("canvas");
    thumb.width = thumb.height = 160;
    thumb.getContext("2d")!.drawImage(canvas.current!, 0, 0, 160, 160);
    // Synced from a connected server: keep the server and its monuments with the save, so Your maps opens it synced.
    const own = synced && synced.seed === seed && synced.size === size;
    savedMaps.save({
      seed,
      size,
      style,
      preset,
      name: `${seed} · ${size / 1000}k`,
      thumb: thumb.toDataURL("image/webp", 0.8),
      savedAt: Date.now(),
      ...(own ? { server: synced.id, serverName: synced.name, monuments: synced.monuments } : {}),
    });
    setSavedNote(own && synced.monuments.length ? `Saved to Your maps with ${synced.monuments.length} monuments from ${synced.name}.` : "Saved to Your maps.");
  };
  const terrain = useTerrain ? savedTerrain() : presetGen(preset);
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
        {synced ? (
          <div className="flex gap-3 rounded-xl border border-line bg-[#0d1433] p-3 text-sm">
            <Icon name="check" size={20} className="mt-0.5 shrink-0 text-koba-green" />
            <div className="space-y-1">
              <p className="font-semibold text-white">Synced from {synced.name}</p>
              <p className="text-xs text-soft">
                {!synced.monuments.length
                  ? "KOBA hasn't read your server's monuments yet. Press Read monuments now on your server page."
                  : synced.seed === seed && synced.size === size
                    ? `Showing the ${synced.monuments.length} monuments that spawned on your server this wipe. The island and the monument spots are KOBA's drawing, not the exact in-game map.`
                    : `Your server's monuments show on its own seed (${synced.seed ?? "?"}, ${synced.size ?? "?"}). Change the seed or size back to see them.`}
              </p>
              <a href={synced.href} className="inline-flex min-h-10 items-center text-xs font-semibold text-white underline">
                Back to {synced.name}
              </a>
            </div>
          </div>
        ) : servers.length ? (
          <ServerPicker servers={servers} />
        ) : (
          <LiveMapCallout />
        )}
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
                <button key={w} type="button" onClick={() => setSize(w)} aria-pressed={size === w} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${size === w ? "border-white ring-1 ring-white font-bold text-white" : "border-line"}`}>
                  {w / 1000}k
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-semibold">Style</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {MAP_STYLES.map((s) => (
                <button key={s.id} type="button" onClick={() => setStyle(s.id)} aria-pressed={style === s.id} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${style === s.id ? "border-white ring-1 ring-white font-bold text-white" : "border-line"}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block text-sm font-semibold">
            Terrain preset
            <Select value={preset} onChange={(e) => setPreset(e.target.value)} disabled={useTerrain} className="field mt-1.5">
              {MAP_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} className="size-4 accent-koba-red" /> Grid
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showMonuments} onChange={(e) => setShowMonuments(e.target.checked)} className="size-4 accent-koba-red" /> {synced?.monuments.length ? "Monuments (spawned on your server)" : "Monuments (example spots)"}
          </label>
          <label className={`flex items-center gap-2 text-sm ${hasTerrain ? "" : "text-muted"}`}>
            <input type="checkbox" disabled={!hasTerrain} checked={useTerrain} onChange={(e) => setUseTerrain(e.target.checked)} className="size-4 accent-koba-red" /> Use my terrain settings
          </label>
          <a href="/tools/terrain" className="text-xs text-koba-red underline">
            {hasTerrain ? "Edit my terrain settings" : "Make my own terrain settings"}
          </a>
          {land !== null ? <p className="text-xs text-muted">About {Math.round(land * 100)}% land.</p> : null}
        </section>
        <section className="card space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={download} className="btn-primary inline-flex items-center gap-2">
              <Icon name="download" size={18} /> PNG
            </button>
            <button type="button" onClick={save} className="btn-ghost inline-flex items-center gap-2">
              <Icon name="star" size={18} /> Save
            </button>
            <CopyButton text={shareUrl} label="Share link" className="btn-ghost" />
            <CopyButton text={[`Seed ${seed}`, `World size ${size}`, ...commands].join("\n")} label="Copy settings" className="btn-ghost" />
          </div>
          {savedNote ? (
            <p className="text-xs text-koba-green" role="status">
              {savedNote} <a href="/maps/saved" className="underline">Open</a>
            </p>
          ) : null}
          <p className="text-xs text-muted">Set the seed and size under Map settings in your host&apos;s panel. Terrain commands go in Custom Boot Commands.</p>
        </section>
      </aside>
    </div>
  );
}

/** Signed in with connected servers: open the map on a server's own seed with the monuments read from it. */
export function ServerPicker({ servers, onPick }: { servers: SyncedServer[]; onPick?: (s: SyncedServer) => void }) {
  return (
    <div className="space-y-2 rounded-xl border border-line bg-[#0d1433] p-3 text-sm">
      <p className="font-semibold text-white">Sync from your server</p>
      <p className="text-xs text-soft">Uses your server&apos;s seed, world size and the monuments KOBA read from its console.</p>
      <ul className="space-y-1">
        {servers.map((s) => {
          const ready = s.seed !== null && !!s.size;
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-soft">
                <span className="font-semibold text-white">{s.name}</span>
                {ready ? ` · ${s.seed} · ${s.size! / 1000}k` : ""}
                {s.monuments.length ? ` · ${s.monuments.length} monuments` : " · monuments not read yet"}
              </span>
              {ready ? (
                onPick ? (
                  <button type="button" onClick={() => onPick(s)} className="btn-ghost min-h-10">
                    Use this server
                  </button>
                ) : (
                  <a href={`/maps?seed=${s.seed}&size=${s.size}&server=${s.id}`} className="btn-ghost min-h-10">
                    Use this server
                  </a>
                )
              ) : (
                <a href={s.href} className="inline-flex min-h-10 items-center text-xs font-semibold text-white underline">
                  Read monuments now
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
