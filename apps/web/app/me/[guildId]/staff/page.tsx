import Link from "next/link";
import Image from "next/image";
import { assignmentsFor, getStaffSettings, prisma, staffEarnings, staffPresence, staffRoleLabel, staffRulesFor } from "@kobabot/core";
import { requireDiscordSession } from "@/lib/session";
import { Icon } from "@/components/Icon";
import { answerInviteAction, clockInAction, clockOutAction, completeAssignmentAction } from "./actions";

export const metadata = { title: "Staff" };
export const dynamic = "force-dynamic";

const SAVED: Record<string, string> = { joined: "Welcome to the team.", declined: "Invite declined.", in: "Clocked in. Stay on the server or in voice, or KOBAbot clocks you out.", out: "Clocked out.", done: "Marked done." };

function money(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
}
function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${minutes % 60}m` : `${minutes}m`;
}

/** A staff member's own page: invite, rules, clock in/out, hours and pay, assignments. Streamers get the same, with their own header. */
export default async function MyStaff({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  const session = await requireDiscordSession(`/me/${guildId}/staff`);
  const [guild, member] = await Promise.all([
    prisma.guild.findUnique({ where: { id: guildId }, select: { name: true } }),
    prisma.staffMember.findUnique({ where: { guildId_discordId: { guildId, discordId: session.discordId } } }),
  ]);
  const settings = await getStaffSettings(guildId);
  const rules = member ? await staffRulesFor(guildId, member.role) : [];
  const active = member?.status === "active";
  const [earn, work, where] = active && member ? await Promise.all([staffEarnings(member.id), assignmentsFor(member), staffPresence(member)]) : [null, [], null];
  const open = work.filter((a) => a.status === "open");
  const done = work.filter((a) => a.status === "done").slice(0, 10);
  const streamer = member?.role === "streamer";

  return (
    <div className="min-h-dvh px-4 pt-5 pb-16">
      <div className="mx-auto max-w-2xl space-y-3">
        <header className="mb-2 flex items-center gap-3">
          <Link href="/" aria-label="KOBA home" className="shrink-0">
            <Image src="/brand/k-icon.png" alt="" width={36} height={36} />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-bold title-shadow">{streamer ? "Streamer hub" : "Staff"}</h1>
            <p className="text-sm text-soft">
              {guild?.name ?? "Unknown server"}
              {member ? ` · ${staffRoleLabel(member.role)} · ${member.paid ? "Paid" : "Volunteer"}` : ""}
            </p>
          </div>
        </header>
        {q.saved ? (
          <p className="card flex items-center gap-2 text-sm">
            <Icon name="check" size={18} className="text-koba-green" /> {SAVED[q.saved] ?? "Saved."}
          </p>
        ) : null}
        {q.error ? (
          <p className="card flex items-center gap-2 text-sm">
            <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
          </p>
        ) : null}

        {!member || member.status === "declined" ? <p className="card">You aren&apos;t on the staff in {guild?.name ?? "this Discord"}.</p> : null}
        {member?.status === "terminated" ? (
          <p className="card">
            You were let go from the staff on {member.terminatedAt?.toISOString().slice(0, 10)}. Reason: {member.terminatedReason}
          </p>
        ) : null}

        {member?.status === "invited" ? (
          <section className="card space-y-3">
            <h2 className="font-display text-lg font-bold title-shadow">You&apos;re invited as {staffRoleLabel(member.role)}</h2>
            <p className="text-sm text-soft">
              {member.paid
                ? `Paid role: ${money(member.rateCents, settings.currency)} ${member.payType === "weekly" ? "a week" : member.payType === "active" ? "for each hour you're on the game server while clocked in" : "an hour clocked in"}. ${guild?.name ?? "The server owner"} pays you, not KOBA. Payouts go through Stripe; you'll be asked to set that up when payouts open.`
                : "Volunteer role (unpaid)."}{" "}
              Shifts are {member.shiftHours} hours{member.weeklyHours ? `, about ${member.weeklyHours} hours a week` : ""}.
            </p>
            <Rules rules={rules} />
            <form action={answerInviteAction.bind(null, guildId, true)} className="space-y-3">
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" name="rules" className="size-5 accent-koba-red" /> I&apos;ve read the staff rules.
              </label>
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary">Join the staff</button>
                <button formAction={answerInviteAction.bind(null, guildId, false)} className="btn-ghost">
                  No thanks
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {active && member && earn ? (
          <>
            <section className="card space-y-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
                <Icon name="clock" size={22} active={!!earn.open} /> {earn.open ? `On shift: ${hours(earn.open.minutesSoFar)}` : "Not clocked in"}
              </h2>
              <p className="text-sm text-soft">
                {where?.serverName ? `You're on ${where.serverName}.` : where?.voice ? "You're in a Discord voice channel." : "You're on no game server and in no voice channel."}{" "}
                {settings.presence === "server" ? "Clock-in needs you on a game server." : settings.presence === "voice" ? "Clock-in needs you in Discord voice." : "Clock-in needs you on a game server or in Discord voice."} You&apos;re clocked out after {settings.awayMinutes} minutes away.
              </p>
              {earn.open ? (
                <p className="text-sm">Shift ends {earn.open.endsAt.toISOString().slice(11, 16)} UTC{member.paid && earn.open.earnedSoFar ? ` · ${money(earn.open.earnedSoFar, settings.currency)} so far` : ""}.</p>
              ) : null}
              <form action={(earn.open ? clockOutAction : clockInAction).bind(null, guildId)}>
                <button className={earn.open ? "btn-ghost w-full sm:w-auto" : "btn-primary w-full sm:w-auto"}>{earn.open ? "Clock out" : "Clock in"}</button>
              </form>
            </section>

            <section className="card grid grid-cols-2 gap-3 text-center">
              <div>
                <p className="text-xs font-bold uppercase text-koba-gold">This week</p>
                <p className="font-display text-2xl font-bold">{hours(earn.week.minutes)}</p>
                {member.weeklyHours ? <p className="text-xs text-muted">of {member.weeklyHours}h expected</p> : null}
                {member.payType === "active" ? <p className="text-xs text-muted">{hours(earn.week.activeMinutes)} on the server</p> : null}
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-koba-gold">{member.paid ? "Earned this week" : "All time"}</p>
                <p className="font-display text-2xl font-bold">{member.paid ? money(earn.week.earnedCents, settings.currency) : hours(earn.allTime.minutes)}</p>
                {member.paid ? <p className="text-xs text-muted">{money(earn.allTime.earnedCents, settings.currency)} all time from shifts</p> : null}
              </div>
            </section>

            <section className="card space-y-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
                <Icon name="flag" size={22} /> Assignments
              </h2>
              {open.length === 0 ? <p className="text-sm text-muted">Nothing open right now.</p> : null}
              <ul className="space-y-2">
                {open.map((a) => (
                  <li key={a.id} className="space-y-2 rounded-2xl border border-line bg-[#0d1433] p-3">
                    <p className="font-bold">{a.title}</p>
                    {a.details ? <p className="whitespace-pre-line text-sm text-soft">{a.details}</p> : null}
                    {a.dueAt ? <p className="text-xs text-muted">Due {a.dueAt.toISOString().slice(0, 16).replace("T", " ")} UTC</p> : null}
                    <form action={completeAssignmentAction.bind(null, guildId, a.id)} className="flex flex-wrap gap-2">
                      <input name="note" maxLength={500} placeholder="Note (optional)" className="field min-w-40 flex-1" />
                      <button className="btn-primary min-h-10 text-sm">Done</button>
                    </form>
                  </li>
                ))}
              </ul>
              {done.length ? (
                <details>
                  <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold">Completed ({done.length})</summary>
                  <ul className="space-y-1 text-sm text-soft">
                    {done.map((a) => (
                      <li key={a.id} className="flex items-center gap-2">
                        <Icon name="check" size={16} className="text-koba-green" /> {a.title}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </section>

            <section className="card space-y-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
                <Icon name="clock" size={22} /> Recent shifts
              </h2>
              {earn.recent.length === 0 ? <p className="text-sm text-muted">No shifts yet.</p> : null}
              <ul className="space-y-1 text-sm">
                {earn.recent.map((s) => (
                  <li key={s.id} className="flex flex-wrap justify-between gap-2 border-b border-line py-1.5 last:border-0">
                    <span>{s.startedAt.toISOString().slice(0, 16).replace("T", " ")} UTC</span>
                    <span className="text-soft">
                      {s.endedAt ? hours(s.minutes ?? 0) : "on now"}
                      {s.endedBy === "away" ? " · clocked out (away)" : s.endedBy === "shift_over" ? " · shift over" : ""}
                      {member.paid && s.earnedCents ? ` · ${money(s.earnedCents, settings.currency)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card space-y-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
                <Icon name="book" size={22} /> Staff rules
              </h2>
              <Rules rules={rules} />
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}

function Rules({ rules }: { rules: { id: string; title: string; body: string }[] }) {
  if (rules.length === 0) return <p className="text-sm text-muted">No staff rules set yet.</p>;
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm">
      {rules.map((r) => (
        <li key={r.id}>
          <span className="font-bold">{r.title}</span>
          {r.body ? <span className="block whitespace-pre-line text-soft">{r.body}</span> : null}
        </li>
      ))}
    </ol>
  );
}
