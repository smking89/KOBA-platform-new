import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { ProfileView } from "@/components/profile/ProfileView";
import { loadProfile, profileMeta } from "@/components/profile/profile-page";

export const revalidate = 300;
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return profileMeta(await loadProfile("server", (await params).slug), "server");
}

/** A server's public page, with its game servers and their live maps. */
export default async function ServerPage({ params }: Props) {
  const p = await loadProfile("server", (await params).slug);
  if (!p) notFound();
  const servers = await prisma.gameServer.findMany({
    where: { guildId: p.ownerKey!, enabled: true },
    select: { id: true, name: true, mapSha: true, mapWorldSize: true },
    orderBy: { name: "asc" },
    take: 20,
  });
  return (
    <PublicShell>
      <ProfileView p={p}>
        {servers.length ? (
          <section className="space-y-2">
            <h2 className="font-display text-lg font-bold uppercase">Game servers</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {servers.map((s) => (
                <li key={s.id}>
                  <Link href={`/maps/servers/${s.id}`} className="card block space-y-1 p-2 hover:border-white/30">
                    {s.mapSha ? (
                      <img src={`/api/maps/server/${s.id}?v=${s.mapSha.slice(0, 12)}`} alt={`${s.name} map`} loading="lazy" className="block aspect-square w-full rounded-lg bg-[#24395a] object-cover" />
                    ) : (
                      <span className="grid aspect-square w-full place-items-center rounded-lg bg-[#24395a] text-muted">
                        <Icon name="map" size={28} />
                      </span>
                    )}
                    <p className="truncate px-1 font-bold">{s.name}</p>
                    <p className="px-1 text-xs text-muted">{s.mapWorldSize / 1000}k · Live map</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </ProfileView>
    </PublicShell>
  );
}
