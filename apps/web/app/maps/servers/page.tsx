import Link from "next/link";
import { prisma } from "@kobabot/core";
import { MapsShell } from "@/components/maps/MapsShell";

export const metadata = { title: "Servers · KOBA Maps" };
export const revalidate = 300;

/** KOBA servers that shared their current map. */
export default async function Servers() {
  const servers = await prisma.gameServer.findMany({
    where: { mapSha: { not: null }, ranked: true, enabled: true },
    select: { id: true, name: true, mapSha: true, mapWorldSize: true, guild: { select: { name: true } } },
    orderBy: { name: "asc" },
    take: 120,
  });
  return (
    <MapsShell active="/maps/servers" title="Servers" intro="Rust Console servers on KOBA and the map they are running now.">
      {servers.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {servers.map((s) => (
            <li key={s.id} className="card space-y-1 p-2">
              <img src={`/api/maps/server/${s.id}?v=${s.mapSha!.slice(0, 12)}`} alt={`${s.name} map`} loading="lazy" className="block aspect-square w-full rounded-lg bg-[#24395a] object-cover" />
              <p className="truncate px-1 font-bold">{s.name}</p>
              <p className="truncate px-1 text-xs text-muted">
                {s.guild.name} · {s.mapWorldSize / 1000}k
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card text-sm text-soft">No servers have shared a map yet.</p>
      )}
      <p className="mt-4 text-xs text-muted">
        Own a server? Upload your map in the dashboard under Servers and it shows here while ranking is on. <Link href="/dashboard" className="underline">Open the dashboard</Link>
      </p>
    </MapsShell>
  );
}
