import { prisma, rankCard, rankKey, TIERS } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, PageHeader } from "@/components/Form";

export const metadata = { title: "Rankings" };

/** KOBA Score for players seen on this server's game servers. The score itself is shared across KOBA. */
export default async function Rankings({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  await requireGuild(guildId);
  const seen = await prisma.playerStat.findMany({ where: { guildId }, select: { gamertag: true, kills: true, deaths: true } });
  const [players, season] = await Promise.all([
    prisma.rankedPlayer.findMany({ where: { key: { in: seen.map((p) => rankKey(p.gamertag)) } }, orderBy: { score: "desc" }, take: 100 }),
    prisma.rankSeason.findFirst({ where: { active: true } }),
  ]);
  return (
    <>
      <PageHeader
        title="Rankings"
        subtitle={`KOBA Score is one ranking across every KOBA server${season ? `. Season: ${season.name}` : ""}. Players who were on your servers are shown.`}
      />
      {players.length === 0 ? (
        <Empty>No ranked players yet. KOBA Score starts counting once your killfeed is on and kills come in.</Empty>
      ) : (
        <section className="card p-0 md:p-0">
          <ol className="divide-y divide-line">
            {players.map((p, i) => {
              const c = rankCard(p);
              return (
                <li key={p.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
                  <span className={`w-7 text-center font-big text-lg ${i < 3 ? "text-koba-gold" : "text-muted"}`}>{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-[16px] font-bold">{p.gamertag}</span>
                    <span className="block text-xs text-muted">
                      {c.tier.label} · Level {c.level}
                      {c.prestige ? ` · Prestige ${c.prestige}` : ""}
                      {p.flagged ? " · Under review" : ""}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-display text-xl font-bold text-koba-gold tabular-nums title-shadow">{p.score.toLocaleString("en-US")}</span>
                    <span className="block text-[11px] text-muted">peak {p.peakScore.toLocaleString("en-US")}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      <section className="card mt-4">
        <h2 className="font-display text-lg font-bold title-shadow">Tiers</h2>
        <ul className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {TIERS.map((t) => (
            <li key={t.name} className="rounded-xl bg-[#0d1433]/70 px-3 py-2">
              <span className="block font-semibold">{t.name}</span>
              <span className="text-xs text-muted">from {t.from === 0 ? "10 fights" : t.from.toLocaleString("en-US")}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
