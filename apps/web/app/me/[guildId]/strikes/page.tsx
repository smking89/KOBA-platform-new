import Link from "next/link";
import Image from "next/image";
import { myStrikes, prisma, strikeLabel } from "@kobabot/core";
import { requireDiscordSession } from "@/lib/session";
import { Icon } from "@/components/Icon";
import { appealStrikeAction } from "../staff/actions";

export const metadata = { title: "My strikes" };
export const dynamic = "force-dynamic";

/** A player's strikes in one Discord, with an appeal button on each. */
export default async function MyStrikes({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  const session = await requireDiscordSession(`/me/${guildId}/strikes`);
  const guild = await prisma.guild.findUnique({ where: { id: guildId }, select: { name: true } });
  const strikes = guild ? await myStrikes(guildId, session.discordId) : [];
  const now = new Date();
  const counting = strikes.filter((s) => s.status === "active" && (!s.expiresAt || s.expiresAt > now)).length;

  return (
    <div className="min-h-dvh px-4 pt-5 pb-16">
      <div className="mx-auto max-w-2xl space-y-3">
        <header className="mb-2 flex items-center gap-3">
          <Link href="/" aria-label="KOBA home" className="shrink-0">
            <Image src="/brand/k-icon.png" alt="" width={36} height={36} />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-bold title-shadow">My strikes</h1>
            <p className="text-sm text-soft">{guild?.name ?? "Unknown server"}</p>
          </div>
        </header>
        {q.saved ? (
          <p className="card flex items-center gap-2 text-sm">
            <Icon name="check" size={18} className="text-koba-green" /> Appeal sent. Staff will look at it.
          </p>
        ) : null}
        {q.error ? (
          <p className="card flex items-center gap-2 text-sm">
            <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
          </p>
        ) : null}
        <p className="card text-sm">
          {counting === 0 ? "You have no strikes that count right now." : `${counting} of 3 strikes count right now.`} The first strike is a warning, the second a strike, and the third is a ban on this Discord&apos;s servers.
        </p>
        {strikes.map((s) => {
          const expired = s.expiresAt && s.expiresAt <= now;
          return (
            <section key={s.id} className="card space-y-2">
              <p className="flex flex-wrap items-center gap-2">
                <span className={`font-display text-lg font-bold ${s.status === "active" && !expired ? "text-koba-red" : "text-muted"}`}>{s.status === "overturned" ? "Lifted" : expired ? "Expired" : strikeLabel(s.level)}</span>
                <span className="text-xs text-muted">
                  {s.createdAt.toISOString().slice(0, 10)}
                  {s.expiresAt && !expired ? ` · stops counting ${s.expiresAt.toISOString().slice(0, 10)}` : ""}
                </span>
              </p>
              <p className="text-sm">{s.reason}</p>
              {s.proof ? (
                /^https:\/\//i.test(s.proof) ? (
                  <a href={s.proof} target="_blank" rel="noopener noreferrer nofollow" className="text-sm underline">
                    See the proof
                  </a>
                ) : (
                  <p className="whitespace-pre-line text-sm text-soft">Proof: {s.proof}</p>
                )
              ) : null}
              {s.appealStatus === "pending" ? <p className="text-sm text-soft">Your appeal is waiting for staff.</p> : null}
              {s.appealStatus === "upheld" ? <p className="text-sm text-soft">Appeal turned down{s.appealNote ? `: ${s.appealNote}` : "."}</p> : null}
              {s.appealStatus === "overturned" ? <p className="text-sm text-soft">Appeal accepted{s.appealNote ? `: ${s.appealNote}` : "."}</p> : null}
              {s.status === "active" && !expired && s.appealStatus === "none" ? (
                <details>
                  <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold">Appeal this strike</summary>
                  <form action={appealStrikeAction.bind(null, guildId, s.id)} className="space-y-2">
                    <textarea name="text" required minLength={10} maxLength={1500} rows={3} placeholder="Why is this strike wrong?" className="field" />
                    <button className="btn-primary w-full sm:w-auto">Send appeal</button>
                  </form>
                  <p className="pt-1 text-xs text-muted">Each strike can be appealed once.</p>
                </details>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}
