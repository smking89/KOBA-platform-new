import { milestonesText, prisma, type Currency, type EconomyRules } from "@kobabot/core";
import { saveEconomyRulesAction, startMintedVoteAction } from "./rules-actions";
import { getTextChannels } from "@/lib/discord";
import { Icon } from "@/components/Icon";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { archiveCurrency, saveCurrency } from "../actions";
import { Select } from "@/components/Select";

export const metadata = { title: "Currencies" };

export default async function Currencies({
  params,
  searchParams,
}: {
  params: Promise<{ guildId: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { guildId } = await params;
  const { error, saved } = await searchParams;
  const [currencies, servers, rules] = await Promise.all([
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" } }),
    prisma.economyRules.findUnique({ where: { guildId } }),
  ]);
  const [channels, votes] = await Promise.all([getTextChannels(guildId).catch(() => []), prisma.mintedVote.findMany({ where: { guildId, status: "open" } })]);
  return (
    <>
      <PageHeader title="Currencies" subtitle="Make as many as you like. Every shop item can be priced in any of them." />
      {error ? <p className="card mb-3 border-koba-red text-sm">{error}</p> : null}
      {saved ? <p className="card mb-3 text-sm">{saved === "vote" ? "Vote started. KOBAbot posts it within a minute." : "Earning rules saved."}</p> : null}
      <div className="space-y-3">
        {currencies.map((c) => (
          <details key={c.id} className="card group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
              <span className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center text-white">
                  <Icon name="money" size={28} />
                </span>
                <span>
                  <span className="font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted">
                    Start {c.startingBalance} · Daily {c.dailyMin}–{c.dailyMax}
                    {c.endsAt ? ` · ends ${c.endsAt.toLocaleDateString()}` : ""}
                  </span>
                </span>
              </span>
              <Icon name="expand" size={20} className="text-muted transition group-open:rotate-180" />
            </summary>
            <CurrencyForm guildId={guildId} currency={c} servers={servers} />
            {c.minted ? <MintedVote guildId={guildId} currency={c} channels={channels} open={votes.find((v) => v.currencyId === c.id)} /> : null}
            <form action={archiveCurrency.bind(null, guildId, c.id)} className="mt-3">
              <button className="btn-ghost w-full text-sm">Archive {c.name}</button>
            </form>
          </details>
        ))}
        <details className="card" open={currencies.length === 0}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
            <Icon name="plus" size={20} /> New currency
          </summary>
          <CurrencyForm guildId={guildId} servers={servers} />
        </details>
      </div>
      {currencies.length ? <RulesForm guildId={guildId} rules={rules} currencies={currencies} channels={channels} /> : null}
    </>
  );
}

function CurrencyForm({ guildId, currency, servers }: { guildId: string; currency?: Currency; servers: { id: string; name: string }[] }) {
  const c = currency;
  return (
    <form action={saveCurrency.bind(null, guildId, c?.id ?? null)} className="mt-4 grid gap-4 sm:grid-cols-2">
      <Field label="Name">
        <input name="name" required maxLength={40} defaultValue={c?.name} placeholder="Coins" className="field" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Discord emoji">
          <input name="emoji" maxLength={8} defaultValue={c?.emoji ?? "🪙"} className="field" />
        </Field>
        <Field label="Color">
          <input name="color" type="color" defaultValue={c?.color ?? "#E10600"} className="field h-11 p-1" />
        </Field>
      </div>
      <Field label="Starting balance" hint="Given the first time a player uses it.">
        <input name="startingBalance" type="number" min={0} inputMode="numeric" defaultValue={c?.startingBalance ?? 0} className="field" />
      </Field>
      <Field label="Max balance" hint="Leave empty for no limit.">
        <input name="maxBalance" type="number" min={1} inputMode="numeric" defaultValue={c?.maxBalance ?? ""} className="field" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Daily min">
          <input name="dailyMin" type="number" min={0} inputMode="numeric" defaultValue={c?.dailyMin ?? 0} className="field" />
        </Field>
        <Field label="Daily max">
          <input name="dailyMax" type="number" min={0} inputMode="numeric" defaultValue={c?.dailyMax ?? 0} className="field" />
        </Field>
      </div>
      <Field label="Daily cooldown (hours)">
        <input name="dailyCooldownHours" type="number" min={1} inputMode="numeric" defaultValue={c?.dailyCooldownHours ?? 24} className="field" />
      </Field>
      <Field label="Used on" hint="All servers, or only one.">
        <Select name="serverId" defaultValue={c?.serverId ?? ""} className="field">
          <option value="">All servers</option>
          {servers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Event end date" hint="For event currencies like Halloween Tokens. Leave empty to never end.">
        <input name="endsAt" type="date" defaultValue={c?.endsAt?.toISOString().slice(0, 10) ?? ""} className="field" />
      </Field>
      <div className="sm:col-span-2">
        <Toggle name="transferable" label="Players can send it to each other" defaultChecked={c?.transferable ?? true} />
      </div>
      <div className="sm:col-span-2">
        {c?.minted ? (
          <p className="text-sm text-soft">
            <b>Minted.</b> It only comes from play: staff give and redeem codes can&apos;t create it. Only a member vote can turn this off.
          </p>
        ) : (
          <Toggle name="minted" label="Minted: only earned by playing, staff can never give it. Only a member vote can undo this." defaultChecked={false} />
        )}
      </div>
      <button className="btn-primary sm:col-span-2">{c ? "Save" : "Create currency"}</button>
    </form>
  );
}

function MintedVote({ guildId, currency, channels, open }: { guildId: string; currency: Currency; channels: { id: string; name: string }[]; open?: { endsAt: Date } }) {
  if (open) return <p className="mt-3 text-sm text-soft">A member vote on {currency.name} is running until {open.endsAt.toUTCString()}.</p>;
  return (
    <form action={startMintedVoteAction.bind(null, guildId, currency.id)} className="mt-3 space-y-2 rounded-2xl border border-line p-3">
      <p className="text-sm text-soft">To stop {currency.name} being minted, members vote for 24 hours. It passes with 60% yes from members with a linked gamertag.</p>
      <Select name="channelId" defaultValue="" className="field">
        <option value="">Channel for the vote</option>
        {channels.map((ch) => (
          <option key={ch.id} value={ch.id}>
            #{ch.name}
          </option>
        ))}
      </Select>
      <button className="btn-ghost w-full text-sm">Start the vote</button>
    </form>
  );
}

function CurrencyPick({ name, value, currencies }: { name: string; value: string | null | undefined; currencies: Currency[] }) {
  return (
    <Select name={name} defaultValue={value ?? ""} className="field">
      <option value="">Pick a currency</option>
      {currencies.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </Select>
  );
}

/** Bank, death penalty, playtime pay, login streak and kill streak rewards (core/src/economy-rules.ts). */
function RulesForm({ guildId, rules: r, currencies, channels }: { guildId: string; rules: EconomyRules | null; currencies: Currency[]; channels: { id: string; name: string }[] }) {
  return (
    <form id="rules" action={saveEconomyRulesAction.bind(null, guildId)} className="mt-6 space-y-4">
      <h2 className="font-display text-xl font-bold title-shadow">Earning rules</h2>
      <section className="card space-y-3">
        <h3 className="font-bold">Bank</h3>
        <p className="text-sm text-muted">Players move coins between wallet and bank with Bank in /menu. Banked coins are safe from the death penalty and kill steals, but can&apos;t be spent until taken out.</p>
        <Toggle name="bankOn" label="Bank is on" defaultChecked={r?.bankOn ?? false} />
        <Field label="Most a player can bank (each currency)" hint="Leave empty for no limit.">
          <input name="bankMax" type="number" min={0} inputMode="numeric" defaultValue={r?.bankMax ?? ""} className="field" />
        </Field>
      </section>
      <section className="card space-y-3">
        <h3 className="font-bold">Death penalty</h3>
        <p className="text-sm text-muted">A linked player who dies loses this percent of their wallet (never their bank). The coins are gone, not given to the killer: use Killfeed steal for that.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Percent lost (0 to 50)" hint="0 turns it off.">
            <input name="deathPct" type="number" min={0} max={50} inputMode="numeric" defaultValue={r?.deathPct ?? 0} className="field" />
          </Field>
          <Field label="Currency">
            <CurrencyPick name="deathCurrencyId" value={r?.deathCurrencyId} currencies={currencies} />
          </Field>
        </div>
        <Toggle name="deathPvpOnly" label="Only when killed by a player (not NPCs, animals or falls)" defaultChecked={r?.deathPvpOnly ?? true} />
      </section>
      <section className="card space-y-3">
        <h3 className="font-bold">Playtime pay</h3>
        <p className="text-sm text-muted">Linked players earn while they&apos;re online on any of your servers. Online time comes from join and leave lines, counted every 5 minutes.</p>
        <Toggle name="playtimeOn" label="Playtime pay is on" defaultChecked={r?.playtimeOn ?? false} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Pay">
            <input name="playtimeAmount" type="number" min={1} inputMode="numeric" defaultValue={r?.playtimeAmount ?? 50} className="field" />
          </Field>
          <Field label="Every (minutes)" hint="Rounded to 5.">
            <input name="playtimeMinutes" type="number" min={5} max={1440} step={5} inputMode="numeric" defaultValue={r?.playtimeMinutes ?? 30} className="field" />
          </Field>
          <Field label="Currency">
            <CurrencyPick name="playtimeCurrencyId" value={r?.playtimeCurrencyId} currencies={currencies} />
          </Field>
        </div>
      </section>
      <section className="card space-y-3">
        <h3 className="font-bold">Login streak</h3>
        <p className="text-sm text-muted">A day counts once a linked player plays the set minutes that day (UTC). Miss a day and the streak starts again. Rewards are paid on the day the streak reaches them.</p>
        <Toggle name="streakOn" label="Login streak is on" defaultChecked={r?.streakOn ?? false} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Minutes a day">
            <input name="streakMinutes" type="number" min={5} max={720} inputMode="numeric" defaultValue={r?.streakMinutes ?? 30} className="field" />
          </Field>
          <Field label="Rewards (day:amount)" hint="Like 3:250, 7:1000, 30:5000">
            <input name="streakMilestones" defaultValue={milestonesText(r?.streakMilestones, "days") || "7:500, 14:1000, 30:2500"} className="field" />
          </Field>
          <Field label="Currency">
            <CurrencyPick name="streakCurrencyId" value={r?.streakCurrencyId} currencies={currencies} />
          </Field>
        </div>
      </section>
      <section className="card space-y-3">
        <h3 className="font-bold">Kill streak rewards</h3>
        <p className="text-sm text-muted">A linked player is paid when their PvP kill streak (kills without dying) reaches a number.</p>
        <Toggle name="killstreakOn" label="Kill streak rewards are on" defaultChecked={r?.killstreakOn ?? false} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Rewards (kills:amount)" hint="Like 3:250, 5:500, 10:1500">
            <input name="killstreakMilestones" defaultValue={milestonesText(r?.killstreakMilestones, "kills") || "3:250, 5:500, 10:1500"} className="field" />
          </Field>
          <Field label="Currency">
            <CurrencyPick name="killstreakCurrencyId" value={r?.killstreakCurrencyId} currencies={currencies} />
          </Field>
        </div>
      </section>
      <section className="card space-y-3">
        <h3 className="font-bold">Kill race</h3>
        <p className="text-sm text-muted">KOBAbot posts a race card. Linked players press Join; PvP kills after joining count. Most kills wins. When it ends, prizes are paid and the next race starts.</p>
        <Toggle name="raceOn" label="Kill race is on" defaultChecked={r?.raceOn ?? false} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Channel">
            <Select name="raceChannelId" defaultValue={r?.raceChannelId ?? ""} className="field">
              <option value="">Pick a channel</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  #{ch.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Days per race" hint="1 to 30. 7 is weekly.">
            <input name="raceDays" type="number" min={1} max={30} inputMode="numeric" defaultValue={r?.raceDays ?? 7} className="field" />
          </Field>
          <Field label="Prizes (1st, 2nd, 3rd...)" hint="Like 5000, 2500, 1000">
            <input name="racePrizes" defaultValue={Array.isArray(r?.racePrizes) && r.racePrizes.length ? (r.racePrizes as number[]).join(", ") : "5000, 2500, 1000"} className="field" />
          </Field>
          <Field label="Prize currency">
            <CurrencyPick name="raceCurrencyId" value={r?.raceCurrencyId} currencies={currencies} />
          </Field>
        </div>
      </section>
      <button className="btn-primary w-full sm:w-auto">Save earning rules</button>
    </form>
  );
}
