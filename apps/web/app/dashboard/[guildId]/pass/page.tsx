import { getPassSettings, listPassRewards, passLeaderboard, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildRoles } from "@/lib/discord";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { newSeasonAction, savePassAction, savePassRewardsAction } from "../community-actions";

export const metadata = { title: "Battle pass" };

export default async function Pass({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [s, rewards, top, currencies, roles] = await Promise.all([
    getPassSettings(guildId),
    listPassRewards(guildId),
    passLeaderboard(guildId, 10),
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: { name: "asc" } }),
    getGuildRoles(guildId),
  ]);
  const at = (tier: number, track: string) => rewards.find((r) => r.tier === tier && r.track === track);
  const RoleSelect = ({ name, value, none = "No role" }: { name: string; value: string | null | undefined; none?: string }) => (
    <Select name={name} defaultValue={value ?? ""} className="field">
      <option value="">{none}</option>
      {roles.map((r) => (
        <option key={r.id} value={r.id}>
          @{r.name}
        </option>
      ))}
    </Select>
  );
  const num = (name: string, value: number, label: string, max = 100000) => (
    <Field label={label}>
      <input name={name} type="number" min={0} max={max} defaultValue={value} className="field" />
    </Field>
  );
  return (
    <>
      <PageHeader title="Battle pass" subtitle="Members earn XP from kills, the daily claim and games, climb tiers and claim rewards. VIP members get a second reward track." />
      <Notice saved={q.saved} error={q.error} map={{}} />

      <form action={savePassAction.bind(null, guildId)} className="card space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Pass rules</h2>
        <p className="text-sm text-muted">Players open it with /me pass or the Battle pass button on the player panel.</p>
        <Toggle name="enabled" label="Battle pass is on" defaultChecked={s.enabled} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Season name">
            <input name="seasonName" maxLength={40} defaultValue={s.seasonName} className="field" />
          </Field>
          {num("tiers", s.tiers, "Tiers", 100)}
          {num("xpPerTier", s.xpPerTier, "XP per tier", 1000000)}
          {num("xpKill", s.xpKill, "XP per player kill")}
          {num("xpPveKill", s.xpPveKill, "XP per PvE kill")}
          {num("xpDaily", s.xpDaily, "XP per daily claim")}
          {num("xpGame", s.xpGame, "XP per game played")}
          <Field label="Pay rewards in">
            <Select name="currencyId" defaultValue={s.currencyId ?? ""} className="field">
              <option value="">Roles only</option>
              {currencies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <h3 className="font-bold">VIP track</h3>
        <p className="text-sm text-muted">Members with the VIP role also get the VIP rewards, including ones they already passed. You sell VIP on your own store and give the role; KOBAbot never takes payment for it.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="VIP role">
            <RoleSelect name="vipRoleId" value={s.vipRoleId} none="No VIP track" />
          </Field>
          <Field label="Your store link" hint="Shown as a Get VIP button.">
            <input name="vipUrl" type="url" placeholder="https://" defaultValue={s.vipUrl ?? ""} className="field" />
          </Field>
          <Field label="Price label" hint="For example $4.99">
            <input name="vipPrice" maxLength={20} defaultValue={s.vipPrice ?? ""} className="field" />
          </Field>
        </div>
        <button className="btn-primary w-full sm:w-auto">Save rules</button>
      </form>

      <form action={savePassRewardsAction.bind(null, guildId)} className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Tier rewards</h2>
        <p className="text-sm text-muted">Leave a tier empty to give nothing at that tier. Amounts are in the currency picked above.</p>
        <div className="space-y-2">
          {Array.from({ length: s.tiers }, (_, n) => n + 1).map((tier) => (
            <div key={tier} className="grid items-end gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[4rem_1fr_1fr_1fr_1fr]">
              <span className="font-display text-lg font-bold">T{tier}</span>
              <Field label="Free amount">
                <input name={`free-amount-${tier}`} type="number" min={0} defaultValue={at(tier, "free")?.amount || ""} className="field" />
              </Field>
              <Field label="Free role">
                <RoleSelect name={`free-role-${tier}`} value={at(tier, "free")?.roleId} />
              </Field>
              <Field label="VIP amount">
                <input name={`vip-amount-${tier}`} type="number" min={0} defaultValue={at(tier, "vip")?.amount || ""} className="field" />
              </Field>
              <Field label="VIP role">
                <RoleSelect name={`vip-role-${tier}`} value={at(tier, "vip")?.roleId} />
              </Field>
            </div>
          ))}
        </div>
        <button className="btn-primary w-full sm:w-auto">Save rewards</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">{s.seasonName}: top players</h2>
        {top.length ? (
          <ol className="space-y-1 text-sm">
            {top.map((r, n) => (
              <li key={r.discordId}>
                {n + 1}. <span className="font-mono">{r.discordId}</span> · tier {r.tier} · {r.xp.toLocaleString("en-US")} XP
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">Nobody has XP yet.</p>
        )}
        <form action={newSeasonAction.bind(null, guildId)} className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
          <Field label="Start a new season" hint="Everyone goes back to tier 0. Rewards stay set up.">
            <input name="name" maxLength={40} placeholder={`Season ${s.season + 1}`} className="field" />
          </Field>
          <button className="btn-ghost">Start new season</button>
        </form>
      </section>
    </>
  );
}
