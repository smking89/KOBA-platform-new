import Link from "next/link";
import { notFound } from "next/navigation";
import { heatPoints, prisma, worldToMap, type HeatRange } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { MapCalibrator } from "@/components/MapCalibrator";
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
  searchParams: Promise<{ saved?: string; error?: string; range?: string; layer?: string; tab?: string }>;
}) {
  const { guildId, serverId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const s = await prisma.gameServer.findFirst({
    where: { id: serverId, guildId },
    select: { id: true, name: true, mapSha: true, mapWidth: true, mapHeight: true, mapWorldSize: true, mapBorder: true },
  });
  if (!s) notFound();
  const range = (RANGES.find((r) => r.id === q.range)?.id ?? "7d") as HeatRange;
  const layer = LAYERS.find((l) => l.id === q.layer)?.id ?? "all";
  const tab = q.tab === "grid" || !s.mapSha ? "grid" : "heat";
  const src = s.mapSha ? `/api/maps/server/${s.id}?v=${s.mapSha.slice(0, 12)}` : null;
  const points = src && tab === "heat" ? await heatPoints(s.id, range, layer) : [];
  const cal = { worldSize: s.mapWorldSize, border: s.mapBorder };
  const href = (p: Record<string, string>) => `?${new URLSearchParams({ tab, range, layer, ...p })}`;

  return (
    <>
      <PageHeader title={s.name} subtitle="Your map picture shows on this server's card and in the server listing. Line up the grid once, then kills show on the heatmap." />
      <Link href={`/dashboard/${guildId}/servers`} className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm text-soft hover:text-white">
        <Icon name="back" size={18} /> Servers
      </Link>
      {q.saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> {q.saved === "map" ? "Map saved. Now line up the grid." : "Grid saved."}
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

      {src && tab === "grid" ? (
        <form action={saveMapCalibration.bind(null, guildId, s.id)} className="card space-y-4">
          <MapCalibrator src={src} width={s.mapWidth ?? 1024} height={s.mapHeight ?? 1024} worldSize={s.mapWorldSize} border={s.mapBorder} />
          <button className="btn-primary w-full sm:w-auto">Save grid</button>
        </form>
      ) : null}

      <form action={uploadServerMap.bind(null, guildId, s.id)} className="card mt-4 grid gap-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="picture" size={22} /> {src ? "Replace the map" : "Upload your map"}
        </h2>
        <p className="text-sm text-soft">PNG, JPEG or WebP, up to 8 MB. It is virus-scanned and redrawn before it is used.</p>
        <input name="file" type="file" accept="image/png,image/jpeg,image/webp" required className="w-full text-xs text-muted file:mr-3 file:min-h-10 file:rounded-full file:border file:border-white/12 file:bg-[#141d40] file:px-4 file:font-display file:text-sm file:font-bold file:text-white" />
        <button className="btn-go">
          <Icon name="upload" size={18} /> Upload map
        </button>
      </form>
    </>
  );
}
