import Link from "next/link";
import { prisma } from "@kobabot/core";
import { Footer } from "@/components/Footer";
import { Empty, PageHeader } from "@/components/Form";
import { getBotGuildIds, inviteUrl } from "@/lib/discord";
import { requireAccountType } from "@/lib/after-sign-in";
import { requireSession } from "@/lib/session";
import { ConfirmButton } from "@/components/ConfirmButton";
import { removeServer } from "./actions";

export const metadata = { title: "Your servers" };

export default async function PickGuild({ searchParams }: { searchParams: Promise<{ removed?: string }> }) {
  const { removed } = await searchParams;
  const session = await requireSession();
  await requireAccountType(session, "/dashboard");
  const [rows, botIn] = await Promise.all([prisma.guild.findMany({ where: { id: { in: session.guildIds } }, orderBy: { name: "asc" } }), getBotGuildIds()]);
  // Only servers the bot is in now. Settings stay saved if the bot is removed, and come back when it is added again.
  // botLeftAt also hides a server straight after Remove, while Discord's bot list is still cached.
  const guilds = (botIn ? rows.filter((g) => botIn.has(g.id)) : rows).filter((g) => !g.botLeftAt);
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
      {removed === "1" ? <p className="card mb-3 text-sm">KOBAbot left that server. Its settings are saved if you add it again.</p> : null}
      {removed === "error" ? <p className="card mb-3 border-koba-red text-sm">Couldn&apos;t reach Discord to remove KOBAbot. Try again in a minute.</p> : null}
      {guilds.length === 0 ? (
        <Empty>No servers yet. Add KOBAbot to a Discord server you manage, then refresh.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {guilds.map((g) => (
            <li key={g.id} className="card flex items-center gap-3 hover:border-white/60">
              <Link href={`/dashboard/${g.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                {g.iconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={g.iconUrl} alt="" className="size-12 rounded-full" />
                ) : (
                  <span className="grid size-12 place-items-center rounded-full bg-koba-red font-bold">
                    {g.name.slice(0, 1)}
                  </span>
                )}
                <span className="truncate font-semibold">{g.name}</span>
              </Link>
              <form action={removeServer.bind(null, g.id)}>
                <ConfirmButton
                  message={`Remove KOBAbot from ${g.name}? It leaves the Discord server and its game servers leave the KOBA app. Settings are kept if you add it again.`}
                  className="min-h-11 rounded-full border border-line px-4 text-sm hover:border-koba-red hover:text-white"
                >
                  Remove
                </ConfirmButton>
              </form>
            </li>
          ))}
        </ul>
      )}
      <Footer />
    </main>
  );
}
