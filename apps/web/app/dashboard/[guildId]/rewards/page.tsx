import { getBountySettings, getReferralSettings, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildRoles, getTextChannels } from "@/lib/discord";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { createVoucherAction, deleteVoucherAction, saveBountyAction, saveReferralAction } from "../community-actions";

export const metadata = { title: "Referrals, codes and bounties" };

export default async function Rewards({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [ref, bounty, currencies, vouchers, bounties, roles, channels] = await Promise.all([
    getReferralSettings(guildId),
    getBountySettings(guildId),
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: { name: "asc" } }),
    prisma.voucher.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.bounty.findMany({ where: { guildId, status: "open" }, orderBy: { amount: "desc" }, take: 50 }),
    getGuildRoles(guildId),
    getTextChannels(guildId),
  ]);
  const cur = (id: string | null) => currencies.find((c) => c.id === id);
  const roleName = (id: string | null) => roles.find((r) => r.id === id)?.name;
  const CurrencySelect = ({ name, value, none }: { name: string; value: string | null; none: string }) => (
    <Select name={name} defaultValue={value ?? ""} className="field">
      <option value="">{none}</option>
      {currencies.map((c) => (
        <option key={c.id} value={c.id}>
          {c.emoji} {c.name}
        </option>
      ))}
    </Select>
  );
  return (
    <>
      <PageHeader title="Referrals, codes and bounties" subtitle="Reward members for bringing friends, hand out redeem codes, and set the rules for bounties and rivals." />
      <Notice saved={q.saved} error={q.error} map={{}} />

      <form action={saveReferralAction.bind(null, guildId)} className="card space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Referrals</h2>
        <p className="text-sm text-muted">Members get a code with /refer code. New members use it with /refer redeem, and both get paid.</p>
        <Toggle name="enabled" label="Referrals are on" defaultChecked={ref.enabled} />
        <Toggle name="requireLink" label="New member needs a linked gamertag first" defaultChecked={ref.requireLink} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pay in">
            <CurrencySelect name="currencyId" value={ref.currencyId} none="No money, just counting" />
          </Field>
          <Field label="Only for members who joined in the last (days)">
            <input name="maxAgeDays" type="number" min={1} max={365} defaultValue={ref.maxAgeDays} className="field w-40" />
          </Field>
          <Field label="Reward for the member who shared the code">
            <input name="ownerReward" type="number" min={0} defaultValue={ref.ownerReward} className="field w-40" />
          </Field>
          <Field label="Reward for the new member">
            <input name="newReward" type="number" min={0} defaultValue={ref.newReward} className="field w-40" />
          </Field>
        </div>
        <button className="btn-primary w-full sm:w-auto">Save referrals</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Redeem codes</h2>
        <p className="text-sm text-muted">Players open /menu → Redeem a code. Staff can also make codes with /server voucher.</p>
        <form action={createVoucherAction.bind(null, guildId)} className="grid gap-4 sm:grid-cols-3">
          <Field label="Code" hint="Empty = random.">
            <input name="code" maxLength={24} className="field uppercase" />
          </Field>
          <Field label="Currency">
            <CurrencySelect name="currencyId" value={null} none="No currency" />
          </Field>
          <Field label="Amount">
            <input name="amount" type="number" min={0} className="field" />
          </Field>
          <Field label="Role">
            <Select name="roleId" defaultValue="" className="field">
              <option value="">No role</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  @{r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Uses">
            <input name="maxUses" type="number" min={1} defaultValue={1} className="field" />
          </Field>
          <Field label="Expires after (days)" hint="Empty = never.">
            <input name="days" type="number" min={1} max={365} className="field" />
          </Field>
          <button className="btn-primary sm:col-span-3 sm:w-auto sm:justify-self-start">Make code</button>
        </form>
        {vouchers.length === 0 ? <Empty>No codes yet.</Empty> : null}
        <ul className="space-y-2">
          {vouchers.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-mono font-bold">{v.code}</span> ·{" "}
                {[v.amount && cur(v.currencyId) ? `${v.amount} ${cur(v.currencyId)!.name}` : null, v.roleId ? `@${roleName(v.roleId) ?? "deleted role"}` : null].filter(Boolean).join(" + ")} · used {v.uses}/{v.maxUses}
                {v.expiresAt ? ` · ends ${v.expiresAt.toISOString().slice(0, 10)}` : ""}
              </span>
              <form action={deleteVoucherAction.bind(null, guildId, v.id)}>
                <button className="btn-ghost">Delete</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <form action={saveBountyAction.bind(null, guildId)} className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Bounties and rivals</h2>
        <p className="text-sm text-muted">
          Players put currency on a gamertag from /menu → Bounties or the bounty board (/server post → Bounty board). The money is held, then paid to whoever kills the target with a linked gamertag, or refunded when it expires. Rivals (/menu → Rivals) race each other to 3, 5 or 10 kills. Both need the killfeed on.
        </p>
        <Toggle name="enabled" label="Bounties are on" defaultChecked={bounty.enabled} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Smallest bounty">
            <input name="minAmount" type="number" min={1} defaultValue={bounty.minAmount} className="field" />
          </Field>
          <Field label="Bounties expire after (days)">
            <input name="expiryDays" type="number" min={1} max={60} defaultValue={bounty.expiryDays} className="field" />
          </Field>
          <Field label="Announce in" hint="Bounties placed, collected, and rival scores.">
            <Select name="channelId" defaultValue={bounty.channelId ?? ""} className="field">
              <option value="">The killfeed channel</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <button className="btn-primary w-full sm:w-auto">Save bounties</button>
        {bounties.length ? (
          <ul className="space-y-1 text-sm">
            {bounties.map((b) => (
              <li key={b.id}>
                <span className="font-bold">{b.target}</span> · {b.amount} {cur(b.currencyId)?.name ?? ""} · ends {b.expiresAt.toISOString().slice(0, 10)}
              </li>
            ))}
          </ul>
        ) : null}
      </form>
    </>
  );
}
