import { GAMES, GAME_ASSET_SLOTS, GAME_DEFAULTS, itemSpinOptions, listGameAssets, prisma, type GameId } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getTextChannels } from "@/lib/discord";
import { formatAmount } from "@/lib/format";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { resetGameArt, saveGameSettings, uploadGameArt } from "../setup-actions";
import { GAME_ICON } from "@/lib/game-icons";

export const metadata = { title: "Games" };

export default async function Games({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string; open?: string }> }) {
  const { guildId } = await params;
  const { saved, error, open } = await searchParams;
  await requireGuild(guildId);
  const since = new Date(Date.now() - 7 * 24 * 3600_000);
  const [settings, currencies, channels, stats, art] = await Promise.all([
    prisma.gameSetting.findMany({ where: { guildId } }),
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    getTextChannels(guildId),
    prisma.gameRound.groupBy({ by: ["game"], where: { guildId, createdAt: { gte: since } }, _count: true, _sum: { bet: true, payout: true } }),
    listGameAssets(guildId),
  ]);
  // Ready games first, then the ones still being ported. Every game's settings can be set now.
  const games = [...GAMES.filter((g) => g.ready), ...GAMES.filter((g) => !g.ready)];
  return (
    <>
      <PageHeader title="Games" subtitle="Players use /play or the Games panel. Virtual currency only: nothing can be bought or cashed out with real money." />
      {saved ? (
        <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm">
          <Icon name="check" size={18} className="text-white" /> Saved {GAMES.find((g) => g.id === saved)?.name}.
        </p>
      ) : null}
      {error ? <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm"><Icon name="warning" size={18} className="shrink-0 text-white" /> {error}</p> : null}
      <div className="space-y-3">
        {games.map((g) => {
          const s = settings.find((x) => x.game === g.id) ?? { ...GAME_DEFAULTS };
          const st = stats.find((x) => x.game === g.id);
          return (
            <details key={g.id} className="card group" open={open === g.id || saved === g.id}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center text-white">
                  <Icon name={GAME_ICON[g.id]} size={28} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-display text-[17px] font-bold title-shadow">
                    {g.name}
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${s.enabled ? "bg-koba-red" : "bg-surface-2 text-muted"}`}>{s.enabled ? "On" : "Off"}</span>
                    {g.ready ? null : <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold uppercase text-koba-gold">Soon</span>}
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
                {g.id === "itemspin" ? (
                  <div className="space-y-3">
                    <p className="text-xs text-muted">Each spin costs the min bet and always wins a real Rust item, which goes to the player's bag to claim on a server.</p>
                    <Toggle name="explosives" label="Explosives can drop (satchels, C4, rockets, grenades)" defaultChecked={itemSpinOptions(s.options).explosives} />
                    <Toggle name="tier3" label="Tier 3 guns can drop (AK, LR-300, L96, M249, MP5, M39)" defaultChecked={itemSpinOptions(s.options).tier3} />
                  </div>
                ) : null}
                <button className="btn-primary w-full sm:w-auto">Save {g.name}</button>
              </form>
              <GameArt guildId={guildId} game={g.id} art={art} />
            </details>
          );
        })}
      </div>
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
            <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:ring-1 peer-checked:ring-white peer-checked:font-bold peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red">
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

/** The owner's own pictures for this game. KOBA's art is used for any part left alone. */
function GameArt({ guildId, game, art }: { guildId: string; game: GameId; art: { game: string; slot: string; sha256: string }[] }) {
  const owner = game === "duel" ? "coinflip" : game;
  const slots = GAME_ASSET_SLOTS[owner];
  if (!slots) return null;
  return (
    <section className="mt-6 space-y-3 border-t border-line pt-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <Icon name="picture" size={20} /> Your own art
      </h3>
      <p className="text-xs text-muted">
        {game === "duel" ? "Duels use the coin flip coin, so change it there. " : ""}PNG, JPEG, WebP or SVG, up to 512 KB. Every picture is virus-scanned and redrawn before it is used. Leave a part alone to keep KOBA&apos;s art.
      </p>
      {game === "duel" ? null : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {slots.map((slot) => {
            const mine = art.find((a) => a.game === owner && a.slot === slot.key);
            const src = mine ? `/dashboard/${guildId}/games/art/${owner}/${slot.key}?v=${mine.sha256.slice(0, 12)}` : slot.defaultSrc;
            return (
              <li key={slot.key} className="rounded-2xl border border-line bg-field p-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt="" width={56} height={56} loading="lazy" className="size-14 object-contain" />
                    ) : (
                      <Icon name="picture" size={24} className="text-muted" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{slot.label}</span>
                    <span className="block text-xs text-muted">{mine ? "Your picture" : slot.hint}</span>
                  </span>
                </div>
                <form action={uploadGameArt.bind(null, guildId, owner, slot.key)} className="mt-3 grid gap-2">
                  <input name="file" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" required className="w-full text-xs text-muted file:mr-3 file:min-h-10 file:rounded-full file:border file:border-white/12 file:bg-[#141d40] file:px-4 file:font-display file:text-sm file:font-bold file:text-white" />
                  <button className="btn-go min-h-10 text-sm">
                    <Icon name="upload" size={18} /> Upload
                  </button>
                </form>
                {mine ? (
                  <form action={resetGameArt.bind(null, guildId, owner, slot.key)} className="mt-2">
                    <button className="inline-flex min-h-10 items-center gap-1 text-xs text-muted hover:text-white">
                      <Icon name="reset" size={16} /> Use KOBA&apos;s art
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
