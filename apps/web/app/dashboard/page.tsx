import Link from "next/link";
import { prisma } from "@kobabot/core";
import { Footer } from "@/components/Footer";
import { Empty, PageHeader } from "@/components/Form";
import { getBotGuildIds, inviteUrl } from "@/lib/discord";
import { requireAccountType } from "@/lib/after-sign-in";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Your servers" };

export default async function PickGuild() {
  const session = await requireSession();
  await requireAccountType(session, "/dashboard");
  const [rows, botIn] = await Promise.all([prisma.guild.findMany({ where: { id: { in: session.guildIds } }, orderBy: { name: "asc" } }), getBotGuildIds()]);
  // Only servers the bot is in now. Settings stay saved if the bot is removed, and come back when it is added again.
  const guilds = botIn ? rows.filter((g) => botIn.has(g.id)) : rows;
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <PageHeader
        title="Your servers"
        subtitle="Discord servers you manage that have KOBAbot."
        action={
          <a href={inviteUrl()} className="btn-primary" target="_blank" rel="noreferrer">
            Add KOBAbot
          </a>
        }
      />
      {session.via && session.via !== "discord" ? (
        <div className="card mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">Discord tells KOBA which servers you manage, so server dashboards need a Discord sign-in. Your KOBA account stays the same.</p>
          <a href={`/api/auth/login?${new URLSearchParams({ provider: "discord", next: "/dashboard" })}`} className="btn-primary min-h-11 px-4">
            Continue with Discord
          </a>
        </div>
      ) : null}
      {guilds.length === 0 ? (
        <Empty>No servers yet. Add KOBAbot to a Discord server you manage, then refresh.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {guilds.map((g) => (
            <li key={g.id}>
              <Link href={`/dashboard/${g.id}`} className="card flex items-center gap-3 hover:border-white/60">
                {g.iconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={g.iconUrl} alt="" className="size-12 rounded-full" />
                ) : (
                  <span className="grid size-12 place-items-center rounded-full bg-koba-red font-bold">
                    {g.name.slice(0, 1)}
                  </span>
                )}
                <span className="font-semibold">{g.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Footer />
    </main>
  );
}
