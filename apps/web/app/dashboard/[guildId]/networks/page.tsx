import { networksFor, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Field, PageHeader } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { acceptNetworkAction, createNetworkAction, declineNetworkAction, inviteNetworkAction, leaveNetworkAction, renameNetworkAction, voteNetworkAction } from "../community-actions";

export const metadata = { title: "Partner networks" };

export default async function Networks({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [nets, currencies] = await Promise.all([networksFor(guildId), prisma.currency.findMany({ where: { guildId, archived: false, networkId: null }, orderBy: { name: "asc" } })]);
  const CurrencySelect = () => (
    <Select name="localCurrencyId" defaultValue={currencies[0]?.id ?? ""} className="field">
      {currencies.map((c) => (
        <option key={c.id} value={c.id}>
          {c.emoji} {c.name}
        </option>
      ))}
    </Select>
  );
  const RateField = ({ coin }: { coin: string }) => (
    <Field label={`How many of yours make 1 ${coin}`} hint="Players exchange at this rate, and it's used to convert back if you leave.">
      <input name="rate" type="number" min={1} defaultValue={1} className="field w-40" />
    </Field>
  );
  const invites = nets.filter((n) => n.member.status !== "active");
  const active = nets.filter((n) => n.member.status === "active");
  return (
    <>
      <PageHeader title="Partner networks" subtitle="Share one currency with partner servers. Players get one balance they can spend in every member server's shops and games and send with /pay. Your other currencies stay yours." />
      <Notice saved={q.saved} error={q.error} map={{}} />

      {invites.map(({ member, network, currency, members }) => (
        <section key={member.id} className="card mb-4 space-y-3">
          <h2 className="font-display text-lg font-bold title-shadow">Invite: {network.name}</h2>
          <p className="text-sm text-muted">
            Members: {members.map((m) => m.name).join(", ")}. Shared currency: {currency.emoji} {currency.name}.
          </p>
          {member.status === "approved" ? (
            <form action={acceptNetworkAction.bind(null, guildId, member.id)} className="grid gap-4 sm:grid-cols-2">
              <Field label="Your currency to link">
                <CurrencySelect />
              </Field>
              <RateField coin={currency.name} />
              <div className="flex gap-2 sm:col-span-2">
                <button className="btn-primary">Join</button>
                <button formAction={declineNetworkAction.bind(null, guildId, member.id)} className="btn-ghost">
                  Decline
                </button>
              </div>
            </form>
          ) : (
            <p className="text-sm">
              Waiting for every member to approve ({member.approvals.length}/{members.length}).
            </p>
          )}
        </section>
      ))}

      {active.map(({ member, network, currency, members, pending }) => (
        <section key={member.id} className="card mb-4 space-y-3">
          <h2 className="font-display text-lg font-bold title-shadow">{network.name}</h2>
          <p className="text-sm">
            Shared currency: <b>{currency.emoji} {currency.name}</b> · your rate: 1 = {member.rate} of your linked currency
          </p>
          <p className="text-sm text-muted">Members: {members.map((m) => m.name).join(", ")}</p>

          {pending.length ? (
            <ul className="space-y-2">
              {pending.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <b>{p.name}</b> · {p.status === "approved" ? "everyone approved, waiting for them to join" : `${p.approvals.length}/${members.length} approved`}
                  </span>
                  {p.status === "invited" && !p.approvals.includes(guildId) ? (
                    <>
                      <form action={voteNetworkAction.bind(null, guildId, p.id, true)}>
                        <button className="btn-primary">Approve</button>
                      </form>
                      <form action={voteNetworkAction.bind(null, guildId, p.id, false)}>
                        <button className="btn-ghost">Block</button>
                      </form>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          <form action={inviteNetworkAction.bind(null, guildId, network.id)} className="flex flex-wrap items-end gap-3">
            <Field label="Invite a server (its server ID)" hint="Every member has to approve, then they choose to join.">
              <input name="target" inputMode="numeric" maxLength={25} className="field" />
            </Field>
            <button className="btn-primary">Invite</button>
          </form>

          {network.ownerGuildId === guildId ? (
            <form action={renameNetworkAction.bind(null, guildId, network.id)} className="flex flex-wrap items-end gap-3">
              <Field label="Currency name">
                <input name="name" maxLength={32} defaultValue={currency.name} className="field" />
              </Field>
              <Field label="Emoji">
                <input name="emoji" maxLength={32} defaultValue={currency.emoji} className="field w-28" />
              </Field>
              <button className="btn-ghost">Save</button>
            </form>
          ) : null}

          <form action={leaveNetworkAction.bind(null, guildId, network.id)} className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
            <Field label="Leave this network" hint="Coins your players gained here (up to what they still hold) turn back into your linked currency at your rate. Type LEAVE.">
              <input name="confirm" maxLength={10} className="field w-40" />
            </Field>
            <button className="btn-ghost">Leave</button>
          </form>
        </section>
      ))}

      <form action={createNetworkAction.bind(null, guildId)} className="card space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Start a network</h2>
        <p className="text-sm text-muted">You can be in more than one network. Each has its own currency, so nothing mixes.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Network name">
            <input name="name" maxLength={40} placeholder="KOBA Alliance" className="field" />
          </Field>
          <Field label="Shared currency name">
            <input name="currencyName" maxLength={32} placeholder="Alliance Coins" className="field" />
          </Field>
          <Field label="Emoji">
            <input name="emoji" maxLength={32} defaultValue="🪙" className="field w-28" />
          </Field>
          <Field label="Your currency to link">
            <CurrencySelect />
          </Field>
          <RateField coin="network coin" />
        </div>
        <button className="btn-primary w-full sm:w-auto">Start network</button>
      </form>
    </>
  );
}
