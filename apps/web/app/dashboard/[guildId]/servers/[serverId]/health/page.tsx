import Link from "next/link";
import { notFound } from "next/navigation";
import {
  SENSOR_RANGES,
  prisma,
  serverMetrics,
  type SensorRange,
} from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Icon } from "@/components/Icon";
import { MetricChart } from "@/components/MetricChart";
import { ServerTabs } from "@/components/ServerTabs";
import { checkServerNow } from "./actions";

export const metadata = { title: "Server health" };

const RANGES: { id: SensorRange; label: string }[] = [
  { id: "1h", label: "1H" },
  { id: "6h", label: "6H" },
  { id: "24h", label: "24H" },
  { id: "7d", label: "7D" },
];

/** Players, entities, framerate and memory from RCON serverinfo every 5 minutes. Cleared when the server wipes. */
export default async function HealthPage({
  params,
  searchParams,
}: {
  params: Promise<{ guildId: string; serverId: string }>;
  searchParams: Promise<{ range?: string; error?: string; checked?: string }>;
}) {
  const { guildId, serverId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const server = await prisma.gameServer.findFirst({
    where: { id: serverId, guildId },
    select: { id: true, name: true },
  });
  if (!server) notFound();
  const range: SensorRange =
    q.range && q.range in SENSOR_RANGES ? (q.range as SensorRange) : "24h";
  const rows = await serverMetrics(server.id, range);
  const series = (pick: (r: (typeof rows)[number]) => number | null) =>
    rows.flatMap((r) =>
      pick(r) === null
        ? []
        : [[r.createdAt.getTime(), pick(r)!] as [number, number]],
    );
  const empty =
    "No readings yet. The bot checks every 5 minutes, or press Check now.";
  const cap = rows.findLast((r) => r.maxPlayers)?.maxPlayers;
  return (
    <div>
      <ServerTabs guildId={guildId} serverId={server.id} on="health" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-bold text-soft">
          Checks every 5 min
        </span>
        <span className="flex-1" />
        <div
          className="flex gap-1 rounded-xl border border-line bg-koba-black p-1"
          role="group"
          aria-label="Time range"
        >
          {RANGES.map((r) => (
            <Link
              key={r.id}
              href={`?range=${r.id}`}
              aria-current={range === r.id ? "true" : undefined}
              className={`grid min-h-9 min-w-11 place-items-center rounded-lg px-2 font-mono text-sm font-bold ${range === r.id ? "border-2 border-white bg-surface text-white" : "text-muted"}`}
            >
              {r.label}
            </Link>
          ))}
        </div>
        <form action={checkServerNow.bind(null, guildId, server.id, range)}>
          <button className="btn-ghost min-h-11 px-4">
            <Icon name="reset" size={18} /> Check now
          </button>
        </form>
      </div>
      {q.error ? (
        <p className="mb-4 rounded-2xl border border-koba-red bg-surface p-3 text-sm font-bold text-white">
          {q.error}
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <MetricChart
          title={cap ? `Players (of ${cap})` : "Players"}
          points={series((r) => r.players)}
          empty={empty}
        />
        <MetricChart
          title="Entity count"
          points={series((r) => r.entities)}
          empty={empty}
        />
        <MetricChart
          title="Framerate"
          unit=" fps"
          digits={1}
          points={series((r) => r.fps)}
          empty={empty}
        />
        <MetricChart
          title="Memory used"
          unit=" MB"
          points={series((r) => r.memoryMb)}
          empty={empty}
        />
      </div>
      <p className="mt-4 text-center text-xs text-muted">
        From RCON serverinfo on {server.name}, every 5 minutes. Kept 7 days and
        cleared when the server wipes.
      </p>
    </div>
  );
}
