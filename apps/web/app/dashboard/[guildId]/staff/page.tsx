import Link from "next/link";
import { PRESENCE_RULES, STAFF_ROLES, STAFF_TERMS, getStaffSettings, prisma, staffRoleLabel, termsAccepted } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildRoles } from "@/lib/discord";
import { Empty, Field, PageHeader } from "@/components/Form";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Icon } from "@/components/Icon";
import { StaffFields } from "./StaffFields";
import { Notice, StaffTabs, money } from "./ui";
import { acceptTermsAction, clockOutStaffAction, inviteStaffAction, saveStaffSettingsAction, terminateStaffAction, updateStaffAction } from "./actions";
import { Select } from "@/components/Select";

export const metadata = { title: "Staff" };

const SAVED: Record<string, string> = { "1": "Saved.", invited: "Invite sent. They accept it on their KOBA staff page.", terminated: "They're off the staff and clocked out.", terms: "Terms accepted. You can add paid staff now." };

export default async function StaffPage({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [settings, members, roles] = await Promise.all([
    getStaffSettings(guildId),
    prisma.staffMember.findMany({ where: { guildId }, orderBy: [{ status: "asc" }, { invitedAt: "asc" }], include: { shifts: { where: { endedAt: null }, take: 1 } } }),
    getGuildRoles(guildId),
  ]);
  const termsOk = termsAccepted(settings);
  const roleMap = settings.roleMap as Record<string, string>;
  const current = members.filter((m) => m.status === "active" || m.status === "invited");
  const past = members.filter((m) => m.status === "terminated" || m.status === "declined");
  const order = new Map(STAFF_ROLES.map((r, i) => [r.id as string, i]));
  current.sort((a, b) => (order.get(a.role) ?? 9) - (order.get(b.role) ?? 9));
  const staffUrl = `/me/${guildId}/staff`;

  return (
    <>
      <PageHeader title="Staff" subtitle="Your staff team: roles, volunteer or paid, shifts and clock-in. Staff use their own page and the Staff panel in Discord." />
      <StaffTabs guildId={guildId} active="team" />
      <Notice saved={q.saved} error={q.error} map={SAVED} />

      {!termsOk ? (
        <form action={acceptTermsAction.bind(null, guildId)} className="card mb-4 space-y-3">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
            <Icon name="dollar" size={22} /> Paying staff
          </h2>
          <p className="text-sm text-soft">Before you add paid staff, please read and accept these terms. Volunteers don&apos;t need them.</p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {STAFF_TERMS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" name="agree" className="size-5 accent-koba-red" /> I accept these terms for this Discord.
          </label>
          <button className="btn-primary w-full sm:w-auto">Accept terms</button>
        </form>
      ) : (
        <p className="card mb-4 flex items-center gap-2 text-sm">
          <Icon name="dollar" size={18} /> Pay terms accepted {settings.termsAcceptedAt?.toISOString().slice(0, 10)}. Pay is worked out from shifts now; payouts through Stripe come next, and you approve each pay run.
        </p>
      )}

      <section className="card space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="users" size={22} /> Team
        </h2>
        {current.length === 0 ? <p className="text-sm text-muted">No staff yet. Invite someone below.</p> : null}
        <ul className="space-y-3">
          {current.map((m) => {
            const open = m.shifts[0];
            return (
              <li key={m.id} className="space-y-2 rounded-2xl border border-line bg-[#0d1433] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{m.username}</span>
                    <span className="block text-xs text-muted">
                      {staffRoleLabel(m.role)} · {m.paid ? `${money(m.rateCents, settings.currency)} ${m.payType === "weekly" ? "a week" : m.payType === "active" ? "an active hour" : "an hour"}` : "Volunteer"} · {m.shiftHours}h shifts
                      {m.status === "invited" ? " · invite waiting" : ""}
                    </span>
                  </span>
                  {open ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-koba-green">
                      <Icon name="clock" size={16} /> On shift
                    </span>
                  ) : null}
                </div>
                <details>
                  <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold">Edit, clock out or let go</summary>
                  <form action={updateStaffAction.bind(null, guildId, m.id)} className="space-y-3 pt-2">
                    <StaffFields m={m} termsOk={termsOk} />
                    <button className="btn-primary w-full sm:w-auto">Save</button>
                  </form>
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                    {open ? (
                      <form action={clockOutStaffAction.bind(null, guildId, m.id)}>
                        <button className="btn-ghost min-h-10 text-sm">Clock them out</button>
                      </form>
                    ) : null}
                    <form action={terminateStaffAction.bind(null, guildId, m.id)} className="flex flex-1 flex-wrap gap-2">
                      <input name="reason" required minLength={3} maxLength={300} placeholder="Why (they see this)" className="field min-w-48 flex-1" />
                      <ConfirmButton message={`Let ${m.username} go? They are clocked out and lose their staff role.`} className="btn-ghost min-h-10 text-sm text-koba-red">
                        {m.status === "invited" ? "Cancel invite" : "Terminate"}
                      </ConfirmButton>
                    </form>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        <form action={inviteStaffAction.bind(null, guildId)} className="space-y-3 border-t border-line pt-3">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="plus" size={18} /> Invite someone
          </p>
          <Field label="Their Discord user ID" hint="Turn on Developer Mode in Discord, right-click them, Copy User ID. They must be in your Discord.">
            <input name="userId" required inputMode="numeric" maxLength={30} placeholder="123456789012345678" className="field" />
          </Field>
          <StaffFields termsOk={termsOk} />
          <button className="btn-primary w-full sm:w-auto">Send invite</button>
        </form>
        <p className="text-xs text-muted">
          Staff accept the invite, read the rules, clock in and see their pay at <Link className="underline" href={staffUrl}>{staffUrl}</Link>. They can clock in from the Staff panel in Discord too.
        </p>
      </section>

      <form action={saveStaffSettingsAction.bind(null, guildId)} className="card mt-4 space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="clock" size={22} /> Clock-in rules
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Staff must be on" hint="Checked when they clock in and every minute after.">
            <Select name="presence" defaultValue={settings.presence} className="field">
              {PRESENCE_RULES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Clock out after away for (minutes)" hint="Stops people clocking in and walking off. 5 to 120.">
            <input name="awayMinutes" type="number" min={5} max={120} defaultValue={settings.awayMinutes} className="field" />
          </Field>
          <Field label="Pay currency" hint="Three letters, like usd, gbp or eur.">
            <input name="currency" maxLength={3} defaultValue={settings.currency} className="field" />
          </Field>
        </div>
        <p className="text-sm text-soft">Being on a game server means playing with the gamertag they linked in your Discord. Console players link it from the Player panel.</p>
        <h3 className="pt-2 font-semibold">Discord role for each staff role</h3>
        <p className="text-xs text-muted">KOBAbot gives it when they accept and takes it when they are let go. Its own role must be above these.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {STAFF_ROLES.map((r) => (
            <Field key={r.id} label={r.label}>
              <Select name={`role_${r.id}`} defaultValue={roleMap[r.id] ?? ""} className="field">
                <option value="">No role</option>
                {roles.map((dr) => (
                  <option key={dr.id} value={dr.id}>
                    @{dr.name}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
        </div>
        <button className="btn-primary w-full sm:w-auto">Save clock-in rules</button>
      </form>

      {past.length ? (
        <section className="card mt-4 space-y-2">
          <h2 className="font-display text-lg font-bold title-shadow">Past staff</h2>
          <ul className="space-y-1 text-sm">
            {past.map((m) => (
              <li key={m.id} className="text-soft">
                {m.username} · {staffRoleLabel(m.role)} · {m.status === "declined" ? "declined the invite" : `let go ${m.terminatedAt?.toISOString().slice(0, 10)}: ${m.terminatedReason}`}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {members.length === 0 ? <Empty>Tip: start with volunteers. Add paid staff once you&apos;ve accepted the pay terms.</Empty> : null}
    </>
  );
}
