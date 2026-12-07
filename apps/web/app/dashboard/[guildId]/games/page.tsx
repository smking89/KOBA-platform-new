import { GAMES, GAME_DEFAULTS, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getTextChannels } from "@/lib/discord";
import { formatAmount } from "@/lib/format";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { saveGameSettings } from "../setup-actions";

export const metadata = { title: "Games" };

export default async function Games({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { guildId } = await params;
  const { saved } = await searchParams;
  await requireGuild(guildId);
  const since = new Date(Date.now() - 7 * 24 * 3600_000);
  const [settings, currencies, channels, stats] = await Promise.all([
    prisma.gameSetting.findMany({ where: { guildId } }),
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    getTextChannels(guildId),
    prisma.gameRound.groupBy({ by: ["game"], where: { guildId, createdAt: { gte: since } }, _count: true, _sum: { bet: true, payout: true } }),
  ]);
  const ready = GAMES.filter((g) => g.ready);
  const soon = GAMES.filter((g) => !g.ready);
  return (
    <>
      <PageHeader title="Games" subtitle="Players use /play or the Games panel. Virtual currency only: nothing can be bought or cashed out with real money." />
      {saved ? (
        <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm">
          <Icon name="check" size={18} className="text-white" /> Saved {GAMES.find((g) => g.id === saved)?.name}.
        </p>
      ) : null}
      <div className="space-y-3">
        {ready.map((g) => {
          const s = settings.find((x) => x.game === g.id) ?? { ...GAME_DEFAULTS };
          const st = stats.find((x) => x.game === g.id);
          return (
            <details key={g.id} className="card group" open={saved === g.id}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3">
                {g.id === "coinflip" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src="/coin-heads.png" alt="" className="size-11 shrink-0" />
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center text-white">
                    <Icon name={g.id === "duel" ? "duel" : g.id === "dice" ? "dice" : g.id === "slots" ? "slots" : g.id === "blackjack" ? "cards" : g.id === "wheel" ? "wheel" : g.id === "roulette" ? "roulette" : g.id === "plinko" ? "plinko" : "games"} size={28} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-semibold">
                    {g.name}
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${s.enabled ? "bg-koba-red" : "bg-surface-2 text-muted"}`}>{s.enabled ? "On" : "Off"}</span>
                  </span>
                  <span className="block text-xs text-muted">
                    {st ? `${st._count} rounds this week · bet ${formatAmount(st._sum.bet ?? 0)} · paid ${formatAmount(st._sum.payout ?? 0)}` : g.blurb}
                  </span>
                </span>
                <Icon name="expand" size={20} className="text-muted transition group-open:rotate-180" />
              </summary>
              <form action={saveGameSettings.bind(null, guildId, g.id)} className="mt-4 space-y-4">
                <Toggle name="enabled" label={`${g.name} is on`} defaultChecked={s.enabled} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Min bet">
                    <input name="minBet" type="number" inputMode="numeric" min={1} defaultValue={s.minBet} className="field" />
                  </Field>
                  <Field label="Max bet">
                    <input name="maxBet" type="number" inputMode="numeric" min={1} defaultValue={s.maxBet} className="field" />
                  </Field>
                  <Field label="House edge %" hint="Taken from winnings only. 0 to 20.">
                    <input name="houseEdgePct" type="number" inputMode="numeric" min={0} max={20} defaultValue={s.houseEdgePct} className="field" />
                  </Field>
                  <Field label="Cooldown (seconds)">
                    <input name="cooldownSeconds" type="number" inputMode="numeric" min={0} max={3600} defaultValue={s.cooldownSeconds} className="field" />
                  </Field>
                </div>
                <Field label="Daily loss limit per player" hint="Most a player can lose in 24 hours, per currency. Empty = no limit.">
                  <input name="dailyLossLimit" type="number" inputMode="numeric" min={1} defaultValue={s.dailyLossLimit ?? ""} className="field" />
                </Field>
                <Chips label="Currencies" hint="None picked = every active currency." name="currencyIds" picked={s.currencyIds} options={currencies.map((c) => ({ id: c.id, label: c.name, color: c.color }))} />
                <Chips label="Channels" hint="None picked = any channel." name="channelIds" picked={s.channelIds} options={channels.map((c) => ({ id: c.id, label: `#${c.name}` }))} />
                <button className="btn-primary w-full sm:w-auto">Save {g.name}</button>
              </form>
            </details>
          );
        })}
      </div>
      <h2 className="mt-8 mb-2 text-sm font-bold uppercase tracking-wider text-muted">Coming soon</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {soon.map((g) => (
          <li key={g.id} className="card flex items-center gap-3 py-3">
            <Icon name="games" size={22} className="shrink-0 text-muted" />
            <span className="min-w-0">
              <span className="block font-semibold">{g.name}</span>
              <span className="block text-xs text-muted">{g.blurb}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Chips({ label, hint, name, picked, options }: { label: string; hint: string; name: string; picked: string[]; options: { id: string; label: string; color?: string }[] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.length === 0 ? <span className="text-sm text-muted">Nothing to pick yet.</span> : null}
        {options.map((o) => (
          <label key={o.id} className="cursor-pointer">
            <input type="checkbox" name={name} value={o.id} defaultChecked={picked.includes(o.id)} className="peer sr-only" />
            <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm peer-checked:border-koba-red peer-checked:bg-koba-red/15 peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red">
              {o.color ? <span className="size-2.5 rounded-full" style={{ backgroundColor: o.color }} aria-hidden /> : null}
              {o.label}
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">{hint}</p>
    </fieldset>
  );
}
