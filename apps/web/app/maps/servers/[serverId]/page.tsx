import Link from "next/link";
import { notFound } from "next/navigation";
import { liveEvents, prisma, storedMonuments, wipeViews } from "@kobabot/core";
import { WipeInfo } from "@/components/maps/WipeInfo";
import { Icon } from "@/components/Icon";
import { LiveMap } from "@/components/maps/LiveMap";
import { MapsShell } from "@/components/maps/MapsShell";

export const dynamic = "force-dynamic";

async function load(serverId: string) {
  return prisma.gameServer.findFirst({
    where: { id: serverId, enabled: true, ranked: true, mapSha: { not: null } },
    select: { id: true, name: true, mapSha: true, mapWidth: true, mapHeight: true, mapWorldSize: true, mapBorder: true, monuments: true, guild: { select: { name: true } } },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ serverId: string }> }) {
  const s = await load((await params).serverId);
  return s ? { title: `${s.name} live map · KOBA Maps`, description: `Monuments and live events on ${s.name}.` } : {};
}

/** A server's real map with its monuments and live events, refreshed every 30 seconds. */
export default async function ServerLiveMap({ params }: { params: Promise<{ serverId: string }> }) {
  const s = await load((await params).serverId);
  if (!s) notFound();
  const events = (await liveEvents(s.id)).filter((e) => e.live || e.source === "custom");
  const [wipe] = await wipeViews([s.id]);
  return (
    <MapsShell active="/maps/servers" title={s.name} intro={`${s.guild.name} · ${s.mapWorldSize / 1000}k map. Monuments and events update on their own.`}>
      <Link href="/maps/servers" className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm text-soft hover:text-white">
        <Icon name="back" size={18} /> Servers
      </Link>
      <div className="card">
        <LiveMap
          src={`/api/maps/server/${s.id}?v=${s.mapSha!.slice(0, 12)}`}
          width={s.mapWidth ?? 1024}
          height={s.mapHeight ?? 1024}
          worldSize={s.mapWorldSize}
          border={s.mapBorder}
          monuments={storedMonuments(s.monuments).map(({ label, x, z }) => ({ label, x, z }))}
          events={events}
          pollUrl={`/api/maps/server/${s.id}/live`}
          alt={`${s.name} map`}
        />
      </div>
      {wipe ? (
        <section className="card mt-4">
          <h2 className="mb-3 font-display text-lg font-bold title-shadow">This wipe</h2>
          <WipeInfo w={wipe} showName={false} />
        </section>
      ) : null}
    </MapsShell>
  );
}
