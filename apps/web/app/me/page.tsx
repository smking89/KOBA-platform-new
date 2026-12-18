import Link from "next/link";
import { identitiesOf, kobaCoinBalance, prisma } from "@kobabot/core";
import { Icon, type IconName } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { requireAccountType } from "@/lib/after-sign-in";
import { requireSession, sessionDiscordId } from "@/lib/session";

export const metadata = { title: "My dashboard" };

const TILES: { href: string; label: string; hint: string; icon: IconName }[] = [
  { href: "/me/profile", label: "My account", hint: "Sign-in, linked Xbox / PlayStation, public page", icon: "users" },
  { href: "/me/messages", label: "DM", hint: "Your KOBA DMs, same as in the apps", icon: "dm" },
  { href: "/me/clan", label: "Clan", hint: "Your clan, invites and ranks", icon: "shield" },
  { href: "/me/astro", label: "Astro", hint: "Check in, spin the wheel, wear looks", icon: "star" },
  { href: "/me/coins", label: "KOBA coins", hint: "Balance, packs and boosts", icon: "coin" },
  { href: "/market", label: "Market", hint: "Kits, bases and services", icon: "market" },
  { href: "/kits", label: "Kit builder", hint: "Build and share kits", icon: "kit" },
];

/** The player dashboard: where Player accounts land after signing in. */
export default async function MyDashboard() {
  const s = await requireSession("/me");
  const account = await requireAccountType(s, "/me");
  const discordId = sessionDiscordId(s);
  const [ids, coins, links] = await Promise.all([
    identitiesOf(s.userId),
    kobaCoinBalance(s.userId).catch(() => 0),
    discordId ? prisma.playerLink.findMany({ where: { discordId }, select: { guildId: true, gamertag: true, guild: { select: { name: true } } }, take: 25 }) : [],
  ]);
  return (
    <PublicShell>
      <div className="mb-4">
        <p className="text-xs font-bold tracking-[0.08em] text-muted uppercase">{account.accountType === "business" ? "Business account" : "Player account"}</p>
        <h1 className="font-display text-3xl font-bold uppercase">Hi, {account.name}</h1>
      </div>

      <section className="card mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-[0.08em] text-muted uppercase">Gamertag</p>
          {ids.length ? (
            <p className="truncate">
              {ids.map((i) => (
                <span key={i.platform} className="mr-3">
                  <b className="text-white">{i.name}</b> <span className="text-sm text-muted">· {i.platform === "psn" ? "PlayStation" : "Xbox"} verified</span>
                </span>
              ))}
            </p>
          ) : (
            <p className="text-sm text-muted">Not verified yet. Prove your Xbox or PlayStation name once and every KOBA server knows you.</p>
          )}
        </div>
        {ids.length ? null : (
          <Link href="/me/profile#linked-accounts" className="btn-primary min-h-11 px-4">
            Verify
          </Link>
        )}
      </section>

      {account.accountType === "business" ? (
        <Link href="/dashboard" className="card mb-4 flex items-center gap-4 hover:border-white">
          <Icon name="servers" size={28} />
          <span className="min-w-0 flex-1">
            <span className="font-display block text-lg font-bold uppercase">Server dashboard</span>
            <span className="block text-sm text-muted">KOBAbot settings for the servers you run</span>
          </span>
          <Icon name="next" size={20} />
        </Link>
      ) : null}

      <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {TILES.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="card flex h-full flex-col gap-2 hover:border-white">
              <Icon name={t.icon} size={26} />
              <span className="font-display font-bold uppercase">{t.label}</span>
              <span className="text-xs text-muted">{t.href === "/me/coins" ? `${coins.toLocaleString("en-US")} coins` : t.hint}</span>
            </Link>
          </li>
        ))}
      </ul>

      <section className="card space-y-2">
        <h2 className="font-display text-sm font-bold tracking-[0.08em] uppercase">My servers</h2>
        {links.length ? (
          <ul className="space-y-2">
            {links.map((l) => (
              <li key={l.guildId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 p-3">
                <span className="min-w-0">
                  <b className="text-white">{l.guild.name}</b> <span className="text-sm text-muted">· as {l.gamertag}</span>
                </span>
                <span className="flex gap-2">
                  <Link href={`/me/${l.guildId}/orp`} className="btn-ghost min-h-10 px-3 text-sm">
                    Base protection
                  </Link>
                  <Link href={`/me/${l.guildId}/strikes`} className="btn-ghost min-h-10 px-3 text-sm">
                    Strikes
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{discordId ? "Join a KOBA Discord server and you'll see it here." : "Link Discord on your account page to see the KOBA Discord servers you play on."}</p>
        )}
      </section>
    </PublicShell>
  );
}
