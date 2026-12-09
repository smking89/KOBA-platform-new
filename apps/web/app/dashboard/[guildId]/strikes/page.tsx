import { getStaffSettings, prisma, strikeLabel } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { GamertagInput, type GamertagHint } from "@/components/GamertagInput";
import { Notice, StaffTabs } from "../staff/ui";
import { decideStrikeAction, issueStrikeAction, retryBanAction, saveStrikeSettingsAction } from "../staff/actions";

export const metadata = { title: "Strikes" };

const BAN_STATE: Record<string, string> = { ban: "Ban being sent", unban: "Unban being sent", done: "Banned on your servers", ban_failed: "Ban failed", unban_failed: "Unban failed" };

function ProofLink({ proof }: { proof: string }) {
  if (!proof) return null;
  return /^https:\/\//i.test(proof) ? (
    <a href={proof} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-sm underline">
      Proof
    </a>
  ) : (
    <span className="block whitespace-pre-line text-sm text-soft">Proof: {proof}</span>
  );
}

export default async function Strikes({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string; q?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const settings = await getStaffSettings(guildId);
  const search = (q.q ?? "").trim().toLowerCase().slice(0, 32);
  const [appeals, strikes, seen, linked] = await Promise.all([
    prisma.strike.findMany({ where: { guildId, appealStatus: "pending", status: "active" }, orderBy: { appealAt: "asc" } }),
    prisma.strike.findMany({ where: { guildId, ...(search ? { key: { contains: search } } : {}) }, orderBy: { createdAt: "desc" }, take: 100 }),
    // Players seen on this server's game servers in the last 2 weeks, online first, for gamertag suggestions.
    prisma.playerPresence.findMany({
      where: { server: { guildId }, lastSeen: { gte: new Date(Date.now() - 14 * 86400_000) } },
      orderBy: [{ online: "desc" }, { lastSeen: "desc" }],
      select: { gamertag: true, online: true },
      take: 300,
    }),
    prisma.playerLink.findMany({ where: { guildId }, select: { gamertag: true }, orderBy: { linkedAt: "desc" }, take: 300 }),
  ]);
  const hints: GamertagHint[] = [];
  const have = new Set<string>();
  for (const h of [...seen, ...linked.map((l) => ({ gamertag: l.gamertag, online: false }))]) {
    const k = h.gamertag.toLowerCase();
    if (have.has(k)) continue;
    have.add(k);
    hints.push(h);
  }
  const now = new Date();

  return (
    <>
      <PageHeader title="Staff" subtitle="The 3-strike rule: the first strike is a warning, the second a strike, the third bans the player on all your servers. Every strike needs a reason, and players can appeal." />
      <StaffTabs guildId={guildId} active="strikes" />
      <Notice saved={q.saved} error={q.error} map={{ issued: "Strike given. The player can see it and appeal." }} />

      <form action={saveStrikeSettingsAction.bind(null, guildId)} className="card space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="warning" size={22} /> 3-strike rule
        </h2>
        <Toggle name="enabled" label="Use the 3-strike rule" defaultChecked={settings.strikesEnabled} />
        <Toggle name="ban" label="Third strike bans on every server" defaultChecked={settings.strikeBan} />
        <Field label="Strikes expire after (days)" hint="Empty or 0 = never. Expired strikes stop counting.">
          <input name="expiryDays" type="number" min={0} max={3650} defaultValue={settings.strikeExpiryDays ?? ""} className="field w-40" />
        </Field>
        <button className="btn-primary w-full sm:w-auto">Save</button>
      </form>

      {appeals.length ? (
        <section className="card mt-4 space-y-3">
          <h2 className="font-display text-lg font-bold title-shadow">Appeals waiting ({appeals.length})</h2>
          <ul className="space-y-3">
            {appeals.map((s) => (
              <li key={s.id} className="space-y-2 rounded-2xl border border-line bg-[#0d1433] p-3">
                <p className="font-bold">
                  {s.gamertag} · {strikeLabel(s.level)}
                </p>
                <p className="text-sm text-soft">Strike: {s.reason}</p>
                <ProofLink proof={s.proof} />
                <p className="whitespace-pre-line text-sm">Appeal: {s.appealText}</p>
                <form className="flex flex-wrap gap-2" action={decideStrikeAction.bind(null, guildId, s.id, true)}>
                  <input name="note" maxLength={500} placeholder="Note to the player (optional)" className="field min-w-48 flex-1" />
                  <button className="btn-primary min-h-10 text-sm">Lift strike</button>
                  <button formAction={decideStrikeAction.bind(null, guildId, s.id, false)} className="btn-ghost min-h-10 text-sm">
                    Keep strike
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form action={issueStrikeAction.bind(null, guildId)} className="card mt-4 space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="plus" size={22} /> Give a strike
        </h2>
        {!settings.strikesEnabled ? <p className="text-sm text-muted">Turn on the 3-strike rule above first.</p> : null}
        <Field label="Gamertag" hint={hints.length ? "Start typing: players seen on your servers show up, online first." : undefined}>
          <GamertagInput name="gamertag" required hints={hints} />
        </Field>
        <Field label="Reason" hint="The player sees this.">
          <textarea name="reason" required maxLength={500} rows={2} className="field" />
        </Field>
        <Field label="Proof" hint="A clip or screenshot link (https://), or paste the chat log.">
          <textarea name="proof" maxLength={1000} rows={2} className="field" />
        </Field>
        <button className="btn-primary w-full sm:w-auto" disabled={!settings.strikesEnabled}>
          Give strike
        </button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">All strikes</h2>
        <form className="flex gap-2">
          <input name="q" defaultValue={q.q ?? ""} placeholder="Search a gamertag" className="field flex-1" />
          <button className="btn-ghost min-h-11">
            <Icon name="search" size={18} />
            <span className="sr-only">Search</span>
          </button>
        </form>
        {strikes.length === 0 ? <p className="text-sm text-muted">No strikes.</p> : null}
        <ul className="space-y-2">
          {strikes.map((s) => {
            const expired = s.expiresAt && s.expiresAt <= now;
            const state = s.status === "overturned" ? "Lifted" : expired ? "Expired" : strikeLabel(s.level);
            return (
              <li key={s.id} className="space-y-1 rounded-2xl border border-line bg-[#0d1433] p-3">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{s.gamertag}</span>
                  <span className={`text-xs font-bold uppercase ${s.status === "active" && !expired ? "text-koba-red" : "text-muted"}`}>{state}</span>
                  <span className="text-xs text-muted">{s.createdAt.toISOString().slice(0, 10)}</span>
                </p>
                <p className="text-sm text-soft">{s.reason}</p>
                <ProofLink proof={s.proof} />
                {s.appealStatus !== "none" ? <p className="text-xs text-muted">Appeal: {s.appealStatus}{s.appealNote ? ` (${s.appealNote})` : ""}</p> : null}
                {BAN_STATE[s.banState] ? (
                  <p className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={s.banState.endsWith("failed") ? "text-koba-gold" : "text-muted"}>
                      {BAN_STATE[s.banState]}
                      {s.banError ? `: ${s.banError}` : ""}
                    </span>
                    {s.banState.endsWith("failed") ? (
                      <form action={retryBanAction.bind(null, guildId, s.id)}>
                        <button className="btn-ghost min-h-9 text-xs">Try again</button>
                      </form>
                    ) : null}
                  </p>
                ) : null}
                {s.status === "active" && s.appealStatus !== "pending" ? (
                  <form action={decideStrikeAction.bind(null, guildId, s.id, true)}>
                    <button className="btn-ghost min-h-10 text-sm">Lift this strike</button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
