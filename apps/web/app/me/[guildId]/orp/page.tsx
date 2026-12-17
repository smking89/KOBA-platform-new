import Image from "next/image";
import Link from "next/link";
import { gridRef, playerOrps, prisma } from "@kobabot/core";
import { requireDiscordSession } from "@/lib/session";
import { BasePicker } from "@/components/BasePicker";
import { Footer } from "@/components/Footer";
import { Icon } from "@/components/Icon";
import { createOrpAction, removeOrpPlayerAction } from "./actions";

export const metadata = { title: "Base protection" };

/** A player's own ORP page: pick the base on the map, add teammates, switch it off. */
export default async function PlayerOrp({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ server?: string; saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  const session = await requireDiscordSession(`/me/${guildId}/orp`);
  const [guild, link] = await Promise.all([
    prisma.guild.findUnique({ where: { id: guildId }, select: { name: true } }),
    prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: session.discordId } } }),
  ]);
  const servers = guild ? await prisma.gameServer.findMany({ where: { guildId, enabled: true, orp: { enabled: true } }, include: { orp: true }, orderBy: { name: "asc" } }) : [];
  const s = servers.find((x) => x.id === q.server) ?? servers[0];
  const mine = s && link ? await playerOrps(s.id, link.gamertag) : [];
  const others = s ? await prisma.orpZone.findMany({ where: { serverId: s.id, state: { not: "removed" }, NOT: { id: { in: mine.map((m) => m.id) } } }, select: { x: true, z: true } }) : [];

  return (
    <div className="min-h-dvh px-4 pt-5 pb-16">
      <div className="mx-auto max-w-2xl">
        <header className="mb-5 flex items-center gap-3">
          <Link href="/" aria-label="KOBA home" className="shrink-0">
            <Image src="/brand/k-icon.png" alt="" width={36} height={36} />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-bold title-shadow">Base protection</h1>
            <p className="text-sm text-soft">{guild?.name ?? "Unknown server"}</p>
          </div>
        </header>
        {!guild ? <p className="card">KOBAbot isn&apos;t in that Discord.</p> : null}
        {guild && !link ? <p className="card">Link your gamertag first: press Link on the KOBAbot panel in {guild.name}.</p> : null}
        {guild && link && !s ? <p className="card">ORP isn&apos;t switched on for any server in {guild.name}.</p> : null}
        {q.saved ? (
          <p className="card mb-3 flex items-center gap-2 text-sm">
            <Icon name="check" size={18} className="text-koba-green" /> {q.saved === "off" ? "ORP is off." : "ORP is on. It starts protecting after the server's waiting time."}
          </p>
        ) : null}
        {q.error ? (
          <p className="card mb-3 flex items-center gap-2 text-sm">
            <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
          </p>
        ) : null}

        {link && s && s.orp ? (
          <>
            {servers.length > 1 ? (
              <nav className="mb-3 flex flex-wrap gap-2" aria-label="Server">
                {servers.map((x) => (
                  <Link key={x.id} href={`?server=${x.id}`} className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${x.id === s.id ? "border-white ring-1 ring-white font-bold text-white" : "border-line"}`}>
                    {x.name}
                  </Link>
                ))}
              </nav>
            ) : null}
            {mine.map((z) => (
              <section key={z.id} className="card mb-3 flex flex-wrap items-center gap-3">
                <Icon name="shield" size={26} active={z.state === "protected"} />
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-base font-bold">
                    {z.state === "protected" ? "Protected" : z.state === "pending" ? "Starting soon" : "Not protected right now"}
                  </span>
                  <span className="block text-xs text-muted">
                    Base at {gridRef(z.x, z.z, s.mapWorldSize)} · {z.members.join(", ")}
                  </span>
                </span>
                {z.ownerKey === link.gamertag.toLowerCase() && s.orp?.playersCanDelete ? (
                  <form action={removeOrpPlayerAction.bind(null, guildId, s.id, z.id)}>
                    <button className="btn-ghost min-h-10 text-sm text-koba-red">Turn off</button>
                  </form>
                ) : null}
              </section>
            ))}
            {mine.length < s.orp.maxPerTeam ? (
              <form action={createOrpAction.bind(null, guildId, s.id)} className="card space-y-4">
                <h2 className="font-display text-lg font-bold title-shadow">Protect your base on {s.name}</h2>
                <p className="text-sm text-soft">
                  When you and your teammates are all offline for {s.orp.offlineMinutes} minutes, your base can&apos;t be raided. It starts {s.orp.delayMinutes} minutes after you switch it on.
                </p>
                <BasePicker
                  src={s.mapSha ? `/api/maps/server/${s.id}?v=${s.mapSha.slice(0, 12)}` : null}
                  width={s.mapWidth ?? 1000}
                  height={s.mapHeight ?? 1000}
                  worldSize={s.mapWorldSize}
                  border={s.mapBorder}
                  radius={s.orp.size}
                  taken={others}
                />
                <label className="block text-sm font-semibold">
                  Teammates&apos; gamertags (up to {s.orp.maxMembers - 1}, one per line)
                  <textarea name="members" rows={3} maxLength={400} className="field mt-1.5" placeholder={"Teammate1\nTeammate2"} />
                </label>
                <button className="btn-primary w-full sm:w-auto">Switch ORP on</button>
              </form>
            ) : null}
          </>
        ) : null}
        <Footer />
      </div>
    </div>
  );
}
