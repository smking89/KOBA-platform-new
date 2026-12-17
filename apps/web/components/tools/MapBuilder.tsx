"use client";
import { useEffect, useRef, useState } from "react";
import { BUILDER_EXAMPLES, GPORTAL_PRESETS, LAND_MONUMENTS, MONUMENT_GROUPS, NEVER_SPAWNS, OFFSHORE_MONUMENTS, buildFromPrompt, type BuiltMap } from "@kobabot/core/map-builder";
import { WORLD_SIZES, genCommands, isSeed, randomSeed } from "@kobabot/core/tools";
import type { Monument } from "@kobabot/core/map-render";
import { MAJOR_MONUMENTS, type MapReply, drawGrid, drawMonuments, drawWatermark, gridSquare, savedMaps } from "../maps/draw";
import { Icon } from "../Icon";
import { LiveMapCallout } from "../maps/LiveMapCallout";
import { CopyButton } from "./CopyButton";
import { Select } from "@/components/Select";
import type { SyncedServer } from "@/lib/map-servers";
import { ServerPicker } from "./MapStudio";

const PX = 512;
/** The picture is drawn at twice the map's size, so grid names and monument names stay sharp. */
const OUT = 1024;

/** Where each host keeps the settings. Nitrado's menu names are confirmed on a live Nitrado server before launch. */
const HOSTS = {
  gportal: { name: "G-Portal", monuments: "Map settings, Land Monuments and Offshore Monuments", boot: "Custom Boot Commands", keepsOld: true },
  nitrado: { name: "Nitrado", monuments: "the server settings, Land Monuments and Offshore Monuments", boot: "the custom boot commands box in the server settings", keepsOld: false },
} as const;
type HostId = keyof typeof HOSTS;
const secureRandom = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! / 2 ** 32;
};

/** Describe a map in a few words; get the boot commands and an approximate preview. */
export function MapBuilder({ servers = [], initial = {} }: { servers?: SyncedServer[]; initial?: { prompt?: string; seed?: string; size?: string; server?: string; want?: string } }) {
  const [prompt, setPrompt] = useState(initial.prompt ?? "");
  const [built, setBuilt] = useState<BuiltMap | null>(null);
  const [size, setSize] = useState(WORLD_SIZES.includes(Number(initial.size)) ? Number(initial.size) : 3500);
  const [seed, setSeed] = useState(0);
  const [serverId, setServerId] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState("");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wanted, setWanted] = useState<string[]>([]);
  const [host, setHost] = useState<HostId>("gportal");
  const [names, setNames] = useState<"all" | "major" | "off">("all");
  const [placed, setPlaced] = useState<Monument[]>([]);
  const [unnamed, setUnnamed] = useState(0);
  const [failed, setFailed] = useState(false);
  const [seedText, setSeedText] = useState("");
  const h = HOSTS[host];
  const canvas = useRef<HTMLCanvasElement>(null);
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);

  useEffect(() => {
    worker.current = new Worker(new URL("./map-worker.ts", import.meta.url), { type: "module" });
    // Opened from Your maps (or a link): rebuild the same map, synced to its server when it has one.
    const from = initial.server ? servers.find((s) => s.id === initial.server) : undefined;
    if (from) syncServer(from, initial.prompt ?? "");
    else {
      setSeed(initial.seed && isSeed(initial.seed) ? Number(initial.seed) : randomSeed(secureRandom));
      if (initial.want) setWanted(initial.want.split("|").filter(Boolean).slice(0, 120));
      if (initial.prompt !== undefined) build(initial.prompt);
    }
    return () => worker.current?.terminate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redraws whenever the settings, seed, size or picked monuments change. Only the newest drawing is shown.
  const wantedKey = wanted.join("|");
  useEffect(() => {
    const w = worker.current;
    if (!w || !built || !seed) return;
    const id = ++job.current;
    setBusy(true);
    setFailed(false);
    w.onmessage = async (e: MessageEvent<MapReply>) => {
      if (e.data.id !== job.current) return;
      const c = canvas.current;
      if (e.data.error || !c) {
        setBusy(false);
        setFailed(Boolean(e.data.error));
        return;
      }
      const src = document.createElement("canvas");
      src.width = src.height = e.data.px;
      src.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(e.data.pixels), e.data.px, e.data.px), 0, 0);
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(src, 0, 0, OUT, OUT);
      drawGrid(ctx, OUT, size);
      const k = OUT / e.data.px;
      const scaled = e.data.monuments.map((m) => ({ ...m, x: m.x * k, y: m.y * k }));
      const shown = drawMonuments(ctx, scaled, OUT, names === "all" ? true : names === "major" ? (m) => MAJOR_MONUMENTS.has(m.name) : false);
      await drawWatermark(ctx, OUT);
      setPlaced(e.data.monuments);
      setUnnamed(names === "all" ? scaled.length - shown.size : names === "major" ? scaled.filter((m) => MAJOR_MONUMENTS.has(m.name)).length - shown.size : 0);
      setBusy(false);
    };
    w.postMessage({ id, seed, size, px: PX, style: "ingame", gen: built.gen, wanted: wanted.length ? wanted : undefined });
    // wanted is read through wantedKey, so a new array with the same picks doesn't redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, seed, size, wantedKey, names]);
  // The server the map is synced from, while the seed and size are still that server's.
  const synced = servers.find((s) => s.id === serverId && s.seed === seed && s.size === size) ?? null;
  /** Uses a connected server's seed, world size and the monuments KOBA read from its console. */
  const syncServer = (s: SyncedServer, text = prompt) => {
    if (s.seed === null || !s.size) return;
    setServerId(s.id);
    setSize(s.size);
    setSeed(s.seed);
    setSeedText("");
    if (s.monuments.length) setWanted([...new Set(s.monuments)]);
    if (!built) build(text);
  };
  const save = () => {
    const c = canvas.current;
    if (!c || !built) return;
    const thumb = document.createElement("canvas");
    thumb.width = thumb.height = 160;
    thumb.getContext("2d")!.drawImage(c, 0, 0, 160, 160);
    savedMaps.save({
      seed,
      size,
      style: "ingame",
      preset: "default",
      name: `${seed} · ${size / 1000}k`,
      thumb: thumb.toDataURL("image/webp", 0.8),
      savedAt: Date.now(),
      prompt,
      monuments: wanted,
      ...(synced ? { server: synced.id, serverName: synced.name } : {}),
    });
    setSavedNote(synced ? `Saved to Your maps with ${wanted.length} monuments from ${synced.name}.` : "Saved to Your maps.");
  };
  const refresh = () => {
    let s = randomSeed(secureRandom);
    while (s === seed) s = randomSeed(secureRandom);
    setSeed(s);
    setSeedText("");
  };
  const usePreset = (s: number) => {
    setSize(GPORTAL_PRESETS.size);
    setSeed(s);
    setSeedText("");
    if (!built) build(prompt);
  };
  const missing = wanted.filter((m) => !NEVER_SPAWNS.includes(m) && !placed.some((p) => p.name === m));

  const build = (text: string) => {
    setPrompt(text);
    const b = buildFromPrompt(text);
    if (b.size) setSize(b.size);
    setBuilt(b);
  };
  const commands = built ? genCommands(built.gen, all) : [];
  const openInEditor = () => {
    if (!built) return;
    localStorage.setItem("koba.terrain.v1", JSON.stringify(built.gen));
    window.location.href = "/tools/terrain";
  };

  const toggle = (items: string[], on: boolean) => setWanted(on ? [...new Set([...wanted, ...items])] : wanted.filter((x) => !items.includes(x)));
  const monuments = (
    <section className="card space-y-3">
      <h2 className="font-display text-lg font-bold">Monuments</h2>
      <p className="text-sm text-soft">
        Tap the monuments you want, then keep only those selected in {h.name} under {h.monuments}. Higher chance, not guaranteed. Fewer selections improve the chance of getting the ones you want.
      </p>
      <div className="divide-y divide-white/8 rounded-xl border border-line lg:max-h-[56vh] lg:overflow-y-auto">
      {MONUMENT_GROUPS.map((g) => {
        const all = g.items.every((m) => wanted.includes(m));
        const picked = g.items.filter((m) => wanted.includes(m)).length;
        return (
          <details key={g.id} open={g.id === "major" || g.id === "offshore"} className="group px-3">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
              <span className="text-sm font-bold text-white">{g.label}</span>
              <span className="flex items-center gap-2 text-xs text-soft">
                {picked ? <span className="font-semibold text-white">{picked} picked</span> : <span>{g.items.length}</span>}
                <Icon name="down" size={16} className="transition-transform group-open:rotate-180" />
              </span>
            </summary>
            <div className="flex justify-end">
              <button type="button" onClick={() => toggle(g.items, !all)} className="min-h-10 text-xs text-soft underline">
                {all ? "Clear" : "Select all"}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 pb-3">
              {g.items.map((m) => {
                const on = wanted.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle([m], !on)}
                    className={`inline-flex min-h-10 items-center gap-1 rounded-full px-2.5 text-xs ${on ? "border-2 border-white bg-[#050d22] font-bold text-white" : "border border-line text-soft hover:text-white"}`}
                  >
                    {on && <Icon name="check" size={14} />}
                    {m}
                  </button>
                );
              })}
            </div>
          </details>
        );
      })}
      </div>
      {wanted.some((m) => NEVER_SPAWNS.includes(m)) && <p className="text-xs text-muted">Junkyard is listed by hosts but doesn&apos;t spawn on console servers, even if selected.</p>}
      {wanted.length > 0 && (
        <div className="space-y-2 rounded-xl border border-line bg-[#0d1433] p-3">
          <p className="text-sm font-semibold text-white">Keep these {wanted.length} selected in {h.name}</p>
          <p className="text-xs text-soft">{[...LAND_MONUMENTS, ...OFFSHORE_MONUMENTS].filter((m) => wanted.includes(m)).join(", ")}</p>
          <CopyButton text={[...LAND_MONUMENTS, ...OFFSHORE_MONUMENTS].filter((m) => wanted.includes(m)).join("\n")} label="Copy list" className="btn-ghost" />
        </div>
      )}
      <p className="text-sm font-semibold text-white">If a monument doesn&apos;t show in game, press Refresh map here for a new seed with the same settings, and put the new seed in {h.name}.</p>
      {built && (
        <button type="button" onClick={refresh} className="btn-ghost min-h-10">
          <Icon name="reset" size={18} /> Refresh map
        </button>
      )}
      <p className="text-xs text-muted">Your server&apos;s Live map on KOBA shows which monuments landed after the restart.</p>
    </section>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
      {/* On wide screens the map (or the form, before a build) stays in view while the right column scrolls. */}
      <div className="space-y-4">
        <form
          className={`card space-y-3 ${built ? "" : "lg:sticky lg:top-20"}`}
          onSubmit={(e) => {
            e.preventDefault();
            build(prompt);
          }}
        >
          <label className="grid gap-1 text-sm font-semibold">
            Describe your map
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={300} rows={3} placeholder="Big snowy island with lots of rivers and mountains" className="field resize-none text-base font-normal" />
          </label>
          <div className="flex flex-wrap gap-2">
            {BUILDER_EXAMPLES.map((x) => (
              <button key={x} type="button" onClick={() => build(x)} className="min-h-10 rounded-full border border-line px-3 text-left text-xs text-soft hover:text-white">
                {x}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">
              Host
              <Select value={host} onChange={(e) => setHost(e.target.value as HostId)} className="field">
                {(Object.keys(HOSTS) as HostId[]).map((id) => (
                  <option key={id} value={id}>
                    {HOSTS[id].name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="grid gap-1 text-sm">
              World size
              <Select value={size} onChange={(e) => setSize(Number(e.target.value))} className="field">
                {WORLD_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s / 1000}k
                  </option>
                ))}
              </Select>
            </label>
            <button className="btn-go w-full whitespace-nowrap sm:w-auto sm:flex-1">
              <Icon name="map" size={18} /> Build map
            </button>
          </div>
          {servers.length > 0 && <ServerPicker servers={servers} onPick={(s) => syncServer(s)} />}
          <div className="space-y-2 border-t border-line pt-3">
            <h3 className="text-sm font-bold text-white">G-Portal 4.5k presets</h3>
            <div className="grid grid-cols-5 gap-1.5">
              {GPORTAL_PRESETS.seeds.map((s) => {
                const on = seed === s && size === GPORTAL_PRESETS.size && Boolean(built);
                return (
                  <button
                    key={s}
                    aria-label={`Preset ${GPORTAL_PRESETS.size}-${s}`}
                    type="button"
                    aria-pressed={on}
                    onClick={() => usePreset(s)}
                    className={`min-h-10 rounded-full text-xs ${on ? "border-2 border-white bg-[#050d22] font-bold text-white" : "border border-line text-soft hover:text-white"}`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                value={seedText}
                onChange={(e) => setSeedText(e.target.value.replace(/\D/g, "").slice(0, 10))}
                inputMode="numeric"
                placeholder="Or type your server's seed"
                aria-label="Seed"
                className="field min-w-0 flex-1 text-base"
              />
              <button
                type="button"
                disabled={!seedText}
                onClick={() => {
                  setSeed(Number(seedText));
                  if (!built) build(prompt);
                }}
                className="btn-ghost min-h-10 whitespace-nowrap disabled:opacity-50"
              >
                Use seed
              </button>
            </div>
            <p className="text-xs text-muted">Each preset is named size-seed, like 4500-11412. KOBA draws the seed with its own generator, so it won&apos;t look like G-Portal&apos;s picture.</p>
          </div>
        </form>

        {built && (
          <section className="card space-y-2 p-2 sm:p-3 lg:sticky lg:top-20">
            <div className="relative">
              <canvas ref={canvas} width={OUT} height={OUT} className="block aspect-square w-full rounded-xl bg-[#173456]" aria-label="Approximate preview of your map" />
              {busy ? <span className="absolute top-2 right-2 rounded-full bg-black/60 px-3 py-1 text-xs">Drawing…</span> : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-xs text-muted">Seed {seed}</span>
              <span className="flex flex-wrap gap-2">
                <button type="button" onClick={save} className="btn-ghost min-h-10">
                  <Icon name="star" size={18} /> Save
                </button>
                <button type="button" onClick={refresh} className="btn-ghost min-h-10">
                  <Icon name="reset" size={18} /> Refresh map
                </button>
              </span>
            </div>
            {savedNote ? (
              <p className="px-1 text-xs text-soft" role="status">
                {savedNote}{" "}
                <a href="/maps/saved" className="underline">
                  Open
                </a>
              </p>
            ) : null}
            {synced ? (
              <p className="flex gap-2 px-1 text-xs text-soft">
                <Icon name="check" size={14} className="mt-0.5 shrink-0 text-koba-green" />
                {synced.monuments.length
                  ? `Synced from ${synced.name}: showing the ${new Set(synced.monuments).size} monuments KOBA read from your server${synced.readAt ? ` on ${synced.readAt}` : ""}. Spots are KOBA's drawing, not the exact in-game map.`
                  : `Synced from ${synced.name}, but KOBA hasn't read its monuments yet. Press Read monuments now on your server page.`}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-soft">
              <span className="inline-flex items-center gap-1.5">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><circle cx="6" cy="6" r="4.5" fill="#14181c" stroke="#fff" strokeWidth="1.5" /></svg> Monument
              </span>
              <span className="inline-flex items-center gap-1.5">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M6 .8 11.2 6 6 11.2.8 6z" fill="#0e2840" stroke="#fff" strokeWidth="1.5" /></svg> Offshore
              </span>
              <span className="inline-flex items-center gap-1.5">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M6 1 11 10.5H1z" fill="#302414" stroke="#fff" strokeWidth="1.5" /></svg> Cave
              </span>
              <span className="ml-auto inline-flex items-center gap-1" role="group" aria-label="Names on the map">
                Names
                {(["all", "major", "off"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={names === v}
                    onClick={() => setNames(v)}
                    className={`min-h-10 rounded-full px-2.5 ${names === v ? "border-2 border-white bg-[#050d22] font-bold text-white" : "border border-line text-soft"}`}
                  >
                    {v === "all" ? "All" : v === "major" ? "Big ones" : "Off"}
                  </button>
                ))}
              </span>
            </div>
            {unnamed > 0 && <p className="px-1 text-xs text-soft">{unnamed} names didn&apos;t fit on the picture.{names === "all" ? " Try Names: Big ones for a busy map." : ""} Every monument and its grid square is in the list below.</p>}
            {placed.length > 0 && (
              <details className="px-1 text-sm">
                <summary className="min-h-10 cursor-pointer content-center font-semibold text-white">Monuments and grid squares ({placed.length})</summary>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-1 pb-2 text-xs text-soft">
                  {[...placed]
                    .map((m) => ({ m, sq: gridSquare(m.x, m.y, PX, size) }))
                    .sort((a, b) => a.m.name.localeCompare(b.m.name))
                    .map(({ m, sq }) => (
                      <li key={m.name} className="flex justify-between gap-2">
                        <span className="truncate">{m.name}</span>
                        <span className="font-semibold text-white">{sq}</span>
                      </li>
                    ))}
                </ul>
              </details>
            )}
            {failed && <p className="px-1 text-xs text-koba-gold">This map couldn&apos;t be drawn. Press Refresh map to try another seed.</p>}
            {!busy && missing.length > 0 && <p className="px-1 text-xs text-soft">No room on this map for: {missing.join(", ")}. Try a bigger size or Refresh map.</p>}
            <p className="flex gap-2 px-1 text-xs text-muted">
              <Icon name="warning" size={14} className="mt-0.5 shrink-0 text-koba-gold" />
              Approximate preview drawn by KOBA&apos;s own generator. Your server&apos;s real map will have the same feel but won&apos;t match exactly.
            </p>
            {!servers.length && <LiveMapCallout />}
          </section>
        )}
      </div>

      <aside className="space-y-4">
        {built ? (
          <>
            <section className="card space-y-2">
              <h2 className="font-display text-lg font-bold">What KOBA understood</h2>
              <ul className="space-y-1 text-sm text-soft">
                {built.understood.map((u) => (
                  <li key={u} className="flex gap-2">
                    <Icon name="check" size={16} className="mt-0.5 shrink-0 text-koba-green" /> {u}
                  </li>
                ))}
              </ul>
            </section>
            {monuments}
            <section className="card space-y-3">
              <h2 className="font-display text-lg font-bold">Boot commands</h2>
              <p className="text-sm text-soft">
                In {h.name}, set the seed and world size, paste these into {h.boot}, then restart.{" "}
                {h.keepsOld ? "G-Portal keeps old commands, so tick the box below if you changed settings before." : "If you changed settings before, tick the box below to reset the old ones."}
              </p>
              <pre className="max-h-72 overflow-auto rounded-xl border border-line bg-[#0d1433] p-3 text-xs text-koba-gold">{[`Seed ${seed}`, `World size ${size}`, ...commands].join("\n")}</pre>
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-4 accent-[#22c55e]" /> Include every setting (resets old ones)
              </label>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={commands.join("\n")} label="Copy commands" />
                <button type="button" onClick={openInEditor} className="btn-ghost">
                  <Icon name="edit" size={18} /> Fine-tune
                </button>
              </div>
            </section>
          </>
        ) : (
          <section className="card space-y-2 text-sm text-soft">
            <h2 className="font-display text-lg font-bold text-white">How it works</h2>
            <p>Say what you want in a few words: biomes (snowy, desert, green, tundra), mountains, hills or flat, rivers, lakes, roads, a small or big island, many islands, a flooded coast or a rocky one.</p>
            <p>KOBA turns it into the official world generation boot commands and shows an approximate preview. Pick the monuments you want too. You select them in G-Portal or Nitrado: they get a higher chance to spawn, but it isn&apos;t guaranteed.</p>
          </section>
        )}
        {!built && monuments}
      </aside>
    </div>
  );
}
