import Link from "next/link";
import { notFound } from "next/navigation";
import { agoLabel, getMessage, heatPoints, liveEvents, parseSaveCreated, prisma, spawnedSummary, storedMonuments, storedSpawned, worldToMap, type HeatRange } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { PendingButton } from "@/components/PendingButton";
import { MapCalibrator } from "@/components/MapCalibrator";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LiveMap } from "@/components/maps/LiveMap";
import { SyncedBadge } from "@/components/maps/WipeInfo";
import { TzOffsetInput } from "@/components/maps/TzOffsetInput";
import { addCustomEvent, refreshServerMonuments, removeCustomEvent, setItemDamage } from "./event-actions";
import { PictureUpload } from "@/components/profile/PictureUpload";
import { saveMapCalibration, uploadServerMap } from "../../setup-actions";

export const metadata = { title: "Server map" };

const RANGES: { id: HeatRange; label: string }[] = [
  { id: "24h", label: "24 hours" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
];
const LAYERS = [
  { id: "all", label: "All" },
  { id: "pvp", label: "PvP" },
  { id: "pve", label: "PvE" },
] as const;

export default async function ServerMap({
  params,
  searchParams,
}: {
  params: Promise<{ guildId: string; serverId: string }>;
  searchParams: Promise<{ saved?: string; error?: string; range?: string; layer?: string; tab?: string; n?: string; read?: string; readError?: string; at?: string }>;
}) {
  const { guildId, serverId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const s = await prisma.gameServer.findFirst({
    where: { id: serverId, guildId },
    select: { id: true, name: true, mapSha: true, mapWidth: true, mapHeight: true, mapWorldSize: true, mapBorder: true, monuments: true, monumentsAt: true, spawned: true, seed: true, worldSize: true, lastSyncAt: true },
  });
  if (!s) notFound();
  const [wipePost, lastWipe] = await Promise.all([
    getMessage(guildId, "wipe.detected"),
    prisma.serverWipe.findFirst({ where: { serverId: s.id }, orderBy: { detectedAt: "desc" }, select: { saveCreated: true, announcedAt: true } }),
  ]);
  const wipedAt = parseSaveCreated(lastWipe?.saveCreated);
  const range = (RANGES.find((r) => r.id === q.range)?.id ?? "7d") as HeatRange;
  const layer = LAYERS.find((l) => l.id === q.layer)?.id ?? "all";
  const tab = !s.mapSha ? "grid" : q.tab === "grid" || q.tab === "live" ? q.tab : "heat";
  const src = s.mapSha ? `/api/maps/server/${s.id}?v=${s.mapSha.slice(0, 12)}` : null;
  const points = src && tab === "heat" ? await heatPoints(s.id, range, layer) : [];
  const cal = { worldSize: s.mapWorldSize, border: s.mapBorder };
  const events = src && tab === "live" ? await liveEvents(s.id) : [];
  const spawned = spawnedSummary(storedSpawned(s.spawned));
  const pins = storedMonuments(s.monuments).map(({ label, x, z }) => ({ label, x, z }));
  const SAVED: Record<string, string> = { map: "Map saved. Now line up the grid.", grid: "Grid saved.", event: "Event saved.", deleted: "Event deleted.", monuments: `Found ${q.n ?? "the"} monuments.`, damageoff: "Item damage is off until the server restarts.", damageon: "Item damage is back on." };
  const href = (p: Record<string, string>) => `?${new URLSearchParams({ tab, range, layer, ...p })}`;

  return (
    <>
      <PageHeader title={s.name} subtitle="Your map picture shows on this server's card and in the server listing. Line up the grid once, then kills show on the heatmap." />
      <Link href={`/dashboard/${guildId}/servers`} className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm text-soft hover:text-white">
        <Icon name="back" size={18} /> Servers
      </Link>
      {q.saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> {SAVED[q.saved] ?? "Saved."}
        </p>
      ) : null}
      {q.error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
        </p>
      ) : null}

      {src ? (
        <div className="switch mb-4">
          <Link href={href({ tab: "heat" })} className={`switch-item ${tab === "heat" ? "switch-on" : ""}`}>
            Heatmap
          </Link>
          <Link href={href({ tab: "live" })} className={`switch-item ${tab === "live" ? "switch-on" : ""}`}>
            Live map
          </Link>
          <Link href={href({ tab: "grid" })} className={`switch-item ${tab === "grid" ? "switch-on" : ""}`}>
            Line up grid
          </Link>
        </div>
      ) : null}

      {src && tab === "heat" ? (
        <section className="card space-y-3">
          <div className="flex flex-wrap gap-2">
            {RANGES.map((r) => (
              <Link key={r.id} href={href({ range: r.id })} className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${r.id === range ? "border-white ring-1 ring-white font-bold text-white" : "border-line"}`}>
                {r.label}
              </Link>
            ))}
            {LAYERS.map((l) => (
              <Link key={l.id} href={href({ layer: l.id })} className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${l.id === layer ? "border-white ring-1 ring-white font-bold text-white" : "border-line"}`}>
                {l.label}
              </Link>
            ))}
          </div>
          <div className="relative overflow-hidden rounded-2xl border border-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`${s.name} map`} width={s.mapWidth ?? 1024} height={s.mapHeight ?? 1024} className="block h-auto w-full" />
            <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-label={`${points.length} kills on the map`}>
              <defs>
                <radialGradient id="hpvp">
                  <stop offset="0" stopColor="#f80801" stopOpacity="0.55" />
                  <stop offset="1" stopColor="#f80801" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="hpve">
                  <stop offset="0" stopColor="#2fd16b" stopOpacity="0.5" />
                  <stop offset="1" stopColor="#2fd16b" stopOpacity="0" />
                </radialGradient>
              </defs>
              {points.map((p, i) => {
                const { u, v } = worldToMap(p.x!, p.z!, cal);
                return <circle key={i} cx={u * 1000} cy={v * 1000} r={14} fill={`url(#${p.pve ? "hpve" : "hpvp"})`} />;
              })}
            </svg>
          </div>
          <p className="text-sm text-soft">
            {points.length === 0
              ? "No kills with a position yet. They show here once your server reports where kills happen."
              : `${points.length.toLocaleString("en-US")} kills. Red is PvP, green is PvE. Brighter means more.`}
          </p>
        </section>
      ) : null}

      {src && tab === "live" ? (
        <div className="space-y-4">
          <section className="card space-y-3">
            <LiveMap src={src} width={s.mapWidth ?? 1024} height={s.mapHeight ?? 1024} worldSize={s.mapWorldSize} border={s.mapBorder} monuments={pins} events={events} alt={`${s.name} map`} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-soft">
              <span>{s.monumentsAt ? `${pins.length} monuments, read from your server ${s.monumentsAt.toISOString().slice(0, 10)}. KOBA checks again every day.` : "KOBA reads your monuments from the server once it connects."}</span>
              <Link href={`/dashboard/${guildId}/messages/wipes`} className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3 py-2">
          <Icon name="announce" size={20} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-white">Wipe post</span>
            <span className="block text-xs text-muted">
              {wipePost.discordEnabled && wipePost.channelId ? "On. Posts the new map and monuments to Discord after each wipe." : "Off. Pick a channel to post the new map and monuments after each wipe."}
            </span>
          </span>
          <span className={`shrink-0 text-xs font-bold ${wipePost.discordEnabled && wipePost.channelId ? "text-koba-green" : "text-muted"}`}>{wipePost.discordEnabled && wipePost.channelId ? "On" : "Off"}</span>
          <Icon name="next" size={18} />
        </Link>
        <form action={refreshServerMonuments.bind(null, guildId, s.id)}>
                <button className="btn-ghost min-h-10">
                  <Icon name="reset" size={18} /> Read monuments now
                </button>
              </form>
            </div>
            {events.filter((e) => e.source === "custom").length ? (
              <ul className="divide-y divide-white/8 rounded-2xl border border-line">
                {events
                  .filter((e) => e.source === "custom")
                  .map((e) => (
                    <li key={e.id} className="flex items-center gap-3 p-3 text-sm">
                      <span className="min-w-0 flex-1 truncate font-semibold text-white">{e.title}</span>
                      <form action={removeCustomEvent.bind(null, guildId, s.id, e.id)}>
                        <ConfirmButton message={`Delete ${e.title}?`} className="btn-ghost min-h-10">
                          <Icon name="trash" size={18} /> Delete
                        </ConfirmButton>
                      </form>
                    </li>
                  ))}
              </ul>
            ) : null}
          </section>
          <form action={addCustomEvent.bind(null, guildId, s.id)} className="card grid gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
              <Icon name="flag" size={22} /> New KOBA event
            </h2>
            <p className="text-sm text-soft">Put your own event on the map with a timer. When it starts, KOBA announces it in Discord and in game, using your Event starts message.</p>
            <LiveMap placing src={src} width={s.mapWidth ?? 1024} height={s.mapHeight ?? 1024} worldSize={s.mapWorldSize} border={s.mapBorder} monuments={pins} events={[]} alt={`${s.name} map`} />
            <label className="grid gap-1 text-sm">
              Name
              <input name="title" required maxLength={60} placeholder="King of the Hill" className="field" />
            </label>
            <label className="grid gap-1 text-sm">
              Details (optional)
              <input name="note" maxLength={200} placeholder="Prize: 5,000 coins" className="field" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                Starts (leave empty for now)
                <input name="startsAt" type="datetime-local" className="field" />
              </label>
              <label className="grid gap-1 text-sm">
                Lasts (minutes)
                <input name="minutes" type="number" min={5} max={1440} defaultValue={60} className="field" />
              </label>
            </div>
            <TzOffsetInput />
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" name="announce" defaultChecked className="size-4 accent-[#22c55e]" /> Announce it in Discord and in game when it starts
            </label>
            <button className="btn-go">
              <Icon name="plus" size={18} /> Add event
            </button>
          </form>
        </div>
      ) : null}

      {src && tab === "grid" ? (
        <form action={saveMapCalibration.bind(null, guildId, s.id)} className="card space-y-4">
          <MapCalibrator src={src} width={s.mapWidth ?? 1024} height={s.mapHeight ?? 1024} worldSize={s.mapWorldSize} border={s.mapBorder} />
          <button className="btn-primary w-full sm:w-auto">Save grid</button>
        </form>
      ) : null}

      <section className="card mt-4 grid gap-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="picture" size={22} /> {src ? "Replace the map" : "Upload your map"}
        </h2>
        <p className="text-sm text-soft">PNG, JPEG or WebP, up to 8 MB. It is virus-scanned and redrawn before it is used.</p>
        <PictureUpload action={uploadServerMap.bind(null, guildId, s.id)} label="Upload map" accept="image/png,image/jpeg,image/webp" />
      </section>

      <section className="card mt-4 grid gap-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="shield" size={22} /> Item damage
        </h2>
        <p className="text-sm text-soft">
          Rust Console has no condition setting for single items. You can only stop every item losing condition, server-wide, so tools and guns never wear down. To keep it after a restart, also turn on <strong>Disable Item Damage</strong> in your host panel under Item Settings.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <form action={setItemDamage.bind(null, guildId, s.id, true)}>
            <button className="btn-primary w-full">Turn item damage off</button>
          </form>
          <form action={setItemDamage.bind(null, guildId, s.id, false)}>
            <button className="btn-ghost w-full">Turn it back on</button>
          </form>
        </div>
      </section>
      <section id="monuments" className="card mt-4 scroll-mt-24 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold title-shadow">Monuments this wipe</h2>
          {s.lastSyncAt ? <SyncedBadge ago={agoLabel(s.lastSyncAt)} /> : null}
        </div>
        {wipedAt ? <p className="text-sm text-soft">Last wipe {agoLabel(wipedAt)} ({lastWipe!.saveCreated} server time). KOBA spots each new wipe from the save time.</p> : null}
        {q.read ? (
          <p className="flex items-center gap-2 text-sm font-semibold text-white" role="status">
            <Icon name="check" size={18} className="text-koba-green" /> Updated just now: {q.read} monuments read from your server.
          </p>
        ) : null}
        {q.readError ? (
          <p className="flex items-center gap-2 text-sm text-white" role="alert">
            <Icon name="warning" size={18} className="shrink-0 text-koba-gold" /> {q.readError}
          </p>
        ) : null}
        {s.seed !== null && s.worldSize ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-soft">
            <span>
              Seed <span className="font-semibold text-white">{s.seed}</span> · World size <span className="font-semibold text-white">{s.worldSize}</span>
            </span>
            <Link href={`/maps?seed=${s.seed}&size=${s.worldSize}&server=${s.id}`} className="inline-flex min-h-10 items-center font-semibold text-white underline">
              See KOBA&apos;s drawing of this seed
            </Link>
          </p>
        ) : null}
        {spawned.length ? (
          <>
            <p className="text-sm text-soft">What spawned on your server, read from the console{s.monumentsAt ? ` on ${s.monumentsAt.toISOString().slice(0, 10)}` : ""}. Check it against the monuments you picked in your host panel.</p>
            <ul className="flex flex-wrap gap-2">
              {spawned.map((m) => (
                <li key={m} className="rounded-full border border-line px-3 py-1.5 text-sm text-white">
                  {m}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-soft">KOBA reads which monuments spawned once your server is connected. After a wipe, press Read monuments now.</p>
        )}
        <form action={refreshServerMonuments.bind(null, guildId, s.id)}>
          <PendingButton className="btn-ghost min-h-10 disabled:opacity-70" pending={<><Icon name="reset" size={18} className="animate-spin" /> Reading your server…</>}>
            <Icon name="reset" size={18} /> Read monuments now
          </PendingButton>
        </form>
      </section>
    </>
  );
}
