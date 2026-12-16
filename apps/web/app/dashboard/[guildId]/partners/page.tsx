import { getPartnerSettings, partnershipsFor, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getTextChannels } from "@/lib/discord";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { endPartnershipAction, savePartnersAction } from "../community-actions";

export const metadata = { title: "Partnerships" };

export default async function Partners({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [s, rows, channels] = await Promise.all([getPartnerSettings(guildId), partnershipsFor(guildId), getTextChannels(guildId)]);
  const names = new Map((await prisma.guild.findMany({ where: { id: { in: rows.flatMap((r) => [r.fromGuildId, r.toGuildId]) } }, select: { id: true, name: true } })).map((g) => [g.id, g.name]));
  const ChannelSelect = ({ name, value, none }: { name: string; value: string | null; none: string }) => (
    <Select name={name} defaultValue={value ?? ""} className="field">
      <option value="">{none}</option>
      {channels.map((c) => (
        <option key={c.id} value={c.id}>
          #{c.name}
        </option>
      ))}
    </Select>
  );
  return (
    <>
      <PageHeader title="Partnerships" subtitle="Team up with other servers that use KOBAbot. Send a request with /server partner in Discord; requests to you arrive in your inbox channel." />
      <Notice saved={q.saved} error={q.error} map={{}} />
      <form action={savePartnersAction.bind(null, guildId)} className="card space-y-3">
        <Toggle name="open" label="Take partnership requests" defaultChecked={s.open} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Requests go to" hint="Staff answer with Accept or Decline there.">
            <ChannelSelect name="inboxChannelId" value={s.inboxChannelId} none="DM the server owner" />
          </Field>
          <Field label="Announce new partners in">
            <ChannelSelect name="announceChannelId" value={s.announceChannelId} none="The requests channel" />
          </Field>
          <Field label="Smallest server you'll partner with (members)">
            <input name="minMembers" type="number" min={0} defaultValue={s.minMembers} className="field w-40" />
          </Field>
          <Field label="Your invite link" hint="Shared with partners when they accept.">
            <input name="inviteUrl" placeholder="https://discord.gg/..." defaultValue={s.inviteUrl ?? ""} className="field" />
          </Field>
        </div>
        <button className="btn-primary w-full sm:w-auto">Save</button>
      </form>
      <section className="card mt-4 space-y-2">
        <h2 className="font-display text-lg font-bold title-shadow">Your partnerships</h2>
        {rows.length === 0 ? <Empty>None yet.</Empty> : null}
        <ul className="space-y-2">
          {rows.map((r) => {
            const other = r.fromGuildId === guildId ? r.toGuildId : r.fromGuildId;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-bold">{r.brand}</span> · {r.fromGuildId === guildId ? "sent to" : "from"} {names.get(other) ?? other} · {r.status}
                  {r.status === "accepted" && r.endsAt ? ` until ${r.endsAt.toISOString().slice(0, 10)}` : ""}
                </span>
                {r.status === "accepted" ? (
                  <form action={endPartnershipAction.bind(null, guildId, r.id)}>
                    <button className="btn-ghost">End</button>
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
