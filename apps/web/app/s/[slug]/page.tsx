import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { ProfileSection, ProfileView } from "@/components/profile/ProfileView";
import { loadProfile, profileMeta } from "@/components/profile/profile-page";

export const revalidate = 60;
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return profileMeta(await loadProfile("server", (await params).slug), "server");
}

/** A server's public page, with its game servers, their live maps and who is online now. */
export default async function ServerPage({ params }: Props) {
  const p = await loadProfile("server", (await params).slug);
  if (!p) notFound();
  const servers = await prisma.gameServer.findMany({
    where: { guildId: p.ownerKey!, enabled: true },
    select: { id: true, name: true, mapSha: true, mapWorldSize: true },
    orderBy: { name: "asc" },
    take: 20,
  });
  const since = new Date(Date.now() - 10 * 60_000);
  const online = servers.length ? await prisma.playerPresence.count({ where: { serverId: { in: servers.map((s) => s.id) }, online: true, lastSeen: { gte: since } } }) : 0;
  const line = `Rust Console${servers.length ? ` · ${servers.length} server${servers.length === 1 ? "" : "s"}` : ""}`;
  return (
    <PublicShell>
      <ProfileView p={p} line={line} live={servers.length ? { online, on: online > 0 } : null}>
        {servers.length ? (
          <ProfileSection kicker="Play" title="Game servers" note="Open one for its live map">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {servers.map((s) => (
                <li key={s.id}>
                  <Link href={`/maps/servers/${s.id}`} className="block space-y-1 rounded-xl border border-line bg-koba-black/40 p-2 hover:border-white/30">
                    {s.mapSha ? (
                      <img src={`/api/maps/server/${s.id}?v=${s.mapSha.slice(0, 12)}`} alt={`${s.name} map`} loading="lazy" className="block aspect-square w-full rounded-lg bg-[#24395a] object-cover" />
                    ) : (
                      <span className="grid aspect-square w-full place-items-center rounded-lg bg-[#24395a] text-muted">
                        <Icon name="map" size={28} />
                      </span>
                    )}
                    <p className="truncate px-1 text-sm font-bold">{s.name}</p>
                    <p className="px-1 text-xs text-muted">{s.mapWorldSize / 1000}k · Live map</p>
                  </Link>
                </li>
              ))}
            </ul>
          </ProfileSection>
        ) : null}
      </ProfileView>
    </PublicShell>
  );
}
