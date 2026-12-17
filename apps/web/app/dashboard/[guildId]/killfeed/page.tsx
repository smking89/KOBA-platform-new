import { DEFAULT_PVE_TEMPLATE, DEFAULT_PVP_TEMPLATE, prisma } from "@kobabot/core";
import { getTextChannels } from "@/lib/discord";
import { requireGuild } from "@/lib/session";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { KillfeedEditor } from "@/components/KillfeedEditor";
import { StyledTextField } from "@/components/TextStyler";
import { saveKillfeed } from "../setup-actions";
import { Select } from "@/components/Select";

export const metadata = { title: "Killfeed" };

export default async function Killfeed({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const { saved, error } = await searchParams;
  await requireGuild(guildId);
  const [s, inGame, channels, currencies, recent, servers] = await Promise.all([
    prisma.killfeedSetting.findUnique({ where: { guildId } }),
    prisma.inGameSetting.findUnique({ where: { guildId } }),
    getTextChannels(guildId),
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.killEvent.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true, killfeedChannelId: true }, orderBy: { name: "asc" } }),
  ]);
  const channelPick = (name: string, value: string | null | undefined, empty: string) => (
    <Select name={name} defaultValue={value ?? ""} className="field">
      <option value="">{empty}</option>
      {channels.map((c) => (
        <option key={c.id} value={c.id}>
          #{c.name}
        </option>
      ))}
    </Select>
  );
  return (
    <>
      <PageHeader title="Killfeed" subtitle="Post every kill from your game servers in Discord, with your own messages. Totals and streaks are kept for every player." />
      {saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> Saved.
        </p>
      ) : null}
      {error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {error}
        </p>
      ) : null}
      <form action={saveKillfeed.bind(null, guildId)} className="space-y-4">
        <section className="card space-y-4">
          <Toggle name="enabled" label="Killfeed is on" defaultChecked={s?.enabled ?? false} />
          <Field label="All servers channel" hint="Kills from every server in this Discord, with {ServerName} in the message if you want it.">
            {channelPick("channelId", s?.channelId, "None")}
          </Field>
          {servers.length > 1 ? (
            <div className="space-y-3">
              <p className="text-sm text-soft">Each server can also have its own channel. A kill goes to the all servers channel and to its server's channel.</p>
              {servers.map((sv) => (
                <Field key={sv.id} label={sv.name}>
                  {channelPick(`server:${sv.id}`, sv.killfeedChannelId, "No own channel")}
                </Field>
              ))}
            </div>
          ) : servers.length === 1 ? (
            <Field label={`${servers[0]!.name} channel`} hint="Optional. Only needed if you want this server in a second channel too.">
              {channelPick(`server:${servers[0]!.id}`, servers[0]!.killfeedChannelId, "No own channel")}
            </Field>
          ) : null}
          <Toggle name="showNpc" label="Show NPC and animal kills" defaultChecked={s?.showNpc ?? false} />
          <Field label="PvE channel" hint="NPC and animal kills go here instead, when they are shown.">
            {channelPick("pveChannelId", s?.pveChannelId, "Same as PvP")}
          </Field>
        </section>

        <section className="card space-y-3">
          <h2 className="font-display text-lg font-bold title-shadow">PvP messages</h2>
          <p className="text-sm text-soft">Add a few and KOBAbot picks one at random for each kill.</p>
          <KillfeedEditor name="pvpTemplates" label="Message" max={10} initial={s?.pvpTemplates.length ? s.pvpTemplates : [DEFAULT_PVP_TEMPLATE]} />
        </section>

        <section className="card space-y-3">
          <h2 className="font-display text-lg font-bold title-shadow">PvE message</h2>
          <p className="text-sm text-soft">Used instead of the PvP messages when an NPC or animal is involved.</p>
          <KillfeedEditor name="pveTemplate" label="PvE message" max={1} initial={[s?.pveTemplate || DEFAULT_PVE_TEMPLATE]} />
        </section>

        <section className="card space-y-3">
          <h2 className="font-display text-lg font-bold title-shadow">In-game killfeed</h2>
          <p className="text-sm text-soft">A line in Rust Console chat for every PvP kill. Colours and gradients work, emojis don&apos;t.</p>
          <Toggle name="killfeedInGame" label="Show PvP kills in game chat" defaultChecked={inGame?.killfeedInGame ?? false} />
          <StyledTextField name="killfeedTemplate" defaultValue={inGame?.killfeedTemplate ?? "{KillerPlayerName} killed {VictimPlayerName}"} hint="Same placeholders as the Discord messages, like {KillerKobaScore} or {Distance}." />
        </section>

        <section className="card space-y-4">
          <h2 className="font-display text-lg font-bold title-shadow">Money for kills</h2>
          <p className="text-sm text-soft">Only between players who linked their gamertag, and only for PvP kills.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Take from the victim (%)" hint="0 to 50. 0 = off.">
              <input name="stealPct" type="number" inputMode="numeric" min={0} max={50} defaultValue={s?.stealPct ?? 0} className="field" />
            </Field>
            <Field label="In this currency">
              <Select name="stealCurrencyId" defaultValue={s?.stealCurrencyId ?? ""} className="field">
                <option value="">None</option>
                {currencies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reward per kill" hint="Paid to the killer. 0 = off.">
              <input name="killReward" type="number" inputMode="numeric" min={0} max={1000000} defaultValue={s?.killReward ?? 0} className="field" />
            </Field>
            <Field label="In this currency">
              <Select name="rewardCurrencyId" defaultValue={s?.rewardCurrencyId ?? ""} className="field">
                <option value="">None</option>
                {currencies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </section>
        <button className="btn-primary w-full sm:w-auto">Save killfeed</button>
      </form>

      <section className="card mt-4">
        <h2 className="font-display text-lg font-bold title-shadow">Latest kills</h2>
        {recent.length === 0 ? (
          <p className="mt-2 text-sm text-muted">None yet. Kills show here once a connected server reports one.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {recent.map((k) => (
              <li key={k.id} className="row-item text-sm">
                <Icon name="weapons" size={18} className={k.pve ? "text-koba-green" : "text-white"} />
                <span className="flex-1">
                  <b>{k.killer}</b> killed <b>{k.victim}</b>
                  {k.weapon ? ` with ${k.weapon}` : ""}
                </span>
                <span className="text-xs text-muted">{k.createdAt.toISOString().slice(11, 16)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
