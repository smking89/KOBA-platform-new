import Link from "next/link";
import { EMOTES, EVENT_PRESETS, EVENT_TYPES, emoteLabel, eventSettings, eventTypeInfo, monumentLabels, prisma, prizesOf, raceGoalLabel, recentRuns, type EventState } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { ConfirmButton } from "@/components/ConfirmButton";
import { GrabSpot } from "@/components/GrabSpot";
import { Notice } from "../staff/ui";
import { grabSpotAction } from "../travel-actions";
import { deleteEventAction, saveEventAction, startEventAction, stopEventAction } from "../events-actions";

export const metadata = { title: "KOBA events" };

const SAVED: Record<string, string> = { event: "Event saved.", deleted: "Deleted.", started: "Event started. Players can join now.", stopped: "Event stopped." };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SPOTS = ["center", "spawnA", "spawnB", "spot"] as const;
type SpotField = (typeof SPOTS)[number];

type Search = { server?: string; edit?: string; type?: string; preset?: string; saved?: string; error?: string } & Partial<Record<SpotField, string>>;
type GameEvent = Awaited<ReturnType<typeof prisma.gameEvent.findMany>>[number];

export default async function Events({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<Search> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" }, select: { id: true, name: true, monuments: true } });
  const header = <PageHeader title="KOBA events" subtitle="Mini-games and world events in game: start them by hand or on a schedule, with prizes for the winners." />;
  if (!servers.length) {
    return (
      <>
        {header}
        <Empty>Add a game server first, under Servers.</Empty>
      </>
    );
  }
  const s = servers.find((x) => x.id === q.server) ?? servers[0]!;
  const link = (p: Record<string, string>) => `?${new URLSearchParams({ server: s.id, ...p })}`;
  const [events, active, runs, currencies] = await Promise.all([
    prisma.gameEvent.findMany({ where: { serverId: s.id }, orderBy: { name: "asc" } }),
    prisma.eventRun.findFirst({ where: { serverId: s.id, status: { in: ["joining", "running"] } }, include: { event: true, players: { orderBy: [{ score: "desc" }, { level: "desc" }] } } }),
    recentRuns(s.id, 10),
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  const lastBox = runs.find((r) => r.event.type === "mystery_box" && r.status === "ended");
  const editing: GameEvent | "new" | null = q.edit === "new" ? "new" : (events.find((e) => e.id === q.edit) ?? null);

  return (
    <>
      {header}
      {servers.length > 1 ? (
        <nav className="mb-3 flex flex-wrap gap-2" aria-label="Server">
          {servers.map((x) => (
            <Link key={x.id} href={`?server=${x.id}`} aria-current={x.id === s.id ? "page" : undefined} className={chip(x.id === s.id)}>
              {x.name}
            </Link>
          ))}
        </nav>
      ) : null}
      <Notice saved={q.saved} error={q.error} map={SAVED} />
      {editing ? (
        <EventForm guildId={guildId} serverId={s.id} e={editing === "new" ? null : editing} q={q} link={link} currencies={currencies} monuments={monumentLabels(s.monuments)} />
      ) : (
        <>
          {active ? (
            <section className="card mb-4 space-y-3">
              <div className="flex items-center gap-2">
                <Icon name="flag" size={24} active />
                <h2 className="flex-1 font-display text-lg font-bold title-shadow">{active.event.name}</h2>
                <span className="text-sm font-semibold text-koba-green">{active.status === "joining" ? "Joining" : "Live"}</span>
              </div>
              <Scores type={active.event.type} state={active.state as EventState} players={active.players} goals={eventSettings(active.event.settings).goals ?? []} />
              <form action={stopEventAction.bind(null, guildId, s.id)}>
                <ConfirmButton className="btn-ghost text-koba-red" message={`Stop ${active.event.name}? Nobody gets a prize.`}>
                  Stop event
                </ConfirmButton>
              </form>
            </section>
          ) : null}
          <section className="card space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="flex-1 font-display text-lg font-bold title-shadow">Your events · {events.length}</h2>
              <Link href={link({ edit: "new" })} className="btn-primary min-h-10">
                <Icon name="plus" size={18} /> Add
              </Link>
            </div>
            {events.length === 0 ? <p className="text-sm text-muted">Pick a ready-made one below or add your own.</p> : null}
            <ul className="space-y-2">
              {events.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
                  <Link href={link({ edit: e.id })} className="flex min-w-0 flex-1 items-center gap-3">
                    <Icon name="flag" size={22} active={e.enabled} />
                    <span className="min-w-0 text-sm">
                      <span className="block font-semibold">{e.name}</span>
                      <span className="block text-xs text-muted">
                        {eventTypeInfo(e.type).label}
                        {e.times.length ? ` · ${e.days.length ? e.days.map((d) => DAYS[d]).join(" ") : "daily"} ${e.times.join(", ")}` : " · by hand"}
                        {e.enabled ? "" : " · off"}
                      </span>
                    </span>
                  </Link>
                  <form action={startEventAction.bind(null, guildId, s.id, e.id)}>
                    <button className="btn-primary min-h-10 text-sm" disabled={!!active}>
                      Start now
                    </button>
                  </form>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              {EVENT_PRESETS.map((p) => (
                <Link key={p.id} href={link({ edit: "new", preset: p.id, type: String(p.input.type) })} className={chip(false)}>
                  <Icon name="plus" size={16} /> {p.label}
                </Link>
              ))}
            </div>
          </section>
          {lastBox ? <MysteryBox state={lastBox.state as EventState} /> : null}
          <section className="card mt-4 space-y-3">
            <h2 className="font-display text-lg font-bold title-shadow">Recent</h2>
            {runs.length === 0 ? <p className="text-sm text-muted">No event has run yet.</p> : null}
            <ul className="space-y-2">
              {runs.map((r) => {
                const res = (r.result ?? {}) as { winners?: { gamertag: string; place: number; prize?: string }[]; reason?: string; team?: string | null };
                const first = res.team ? `Team ${res.team}` : (res.winners ?? []).filter((w) => w.place === 1 || w.place === undefined).map((w) => w.gamertag).join(", ");
                return (
                  <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                    <Icon name={r.status === "cancelled" ? "close" : "star"} size={20} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{r.event.name}</span>
                      <span className="block text-xs text-muted">
                        {r.startedAt.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC · {r._count.players} players ·{" "}
                        {r.status === "cancelled" ? `cancelled (${res.reason ?? ""})` : r.status === "ended" ? (first ? `won by ${first}` : "no winner") : r.status}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
      <p className="mt-4 text-xs text-muted">
        What players see in game and on Discord is under{" "}
        <Link href={`/dashboard/${guildId}/messages/events`} className="underline">
          Messages
        </Link>
        . Money prizes go to the winner's linked Discord account.
      </p>
    </>
  );
}

const chip = (on: boolean) => `inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-sm ${on ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`;

function Scores({ type, state, players, goals }: { type: string; state: EventState; players: { id: string; gamertag: string; score: number; level: number; out: boolean; team: number }[]; goals: ReturnType<typeof eventSettings>["goals"] & {} }) {
  if (type === "wipe_race") {
    return (
      <ul className="space-y-1 text-sm">
        {goals.map((g, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>{raceGoalLabel(g)}</span>
            <span className="font-semibold">{state.goals?.[i]?.winner ?? "open"}</span>
          </li>
        ))}
      </ul>
    );
  }
  const teams = type === "tdm" ? state.teams : type === "scrims" ? state.rounds : null;
  return (
    <div className="space-y-2 text-sm">
      {teams ? (
        <p className="font-display text-2xl font-bold">
          <span className="text-koba-red">Red {teams[0]}</span> <span className="text-muted">-</span> <span className="text-sky-400">{teams[1]} Blue</span>
        </p>
      ) : null}
      <p className="text-xs text-muted">{players.length} players</p>
      <ul className="grid gap-1 sm:grid-cols-2">
        {players.slice(0, 20).map((p) => (
          <li key={p.id} className={`flex justify-between rounded-xl border border-line px-3 py-2 ${p.out ? "opacity-50" : ""}`}>
            <span>
              {teams ? <span className={p.team ? "text-sky-400" : "text-koba-red"}>● </span> : null}
              {p.gamertag}
            </span>
            <span className="font-semibold">{type === "gun_game" ? `Lv ${p.level + 1}` : type === "kotr" ? (p.out ? "out" : "in") : p.score}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The last Mystery Box, replayed as a spinning reel that lands on the kit. */
function MysteryBox({ state }: { state: EventState }) {
  const box = state.box;
  if (!box) return null;
  const reel = [...Array(4)].flatMap(() => box.kits).concat(box.kit);
  const stop = (reel.length - 1) * 3;
  return (
    <section className="card mt-4 space-y-2 text-center">
      <h2 className="font-display text-lg font-bold title-shadow">Last Mystery Box</h2>
      <style>{`@keyframes koba-spin{from{transform:translateY(0)}to{transform:translateY(-${stop}rem)}}`}</style>
      <div className="mx-auto h-12 max-w-xs overflow-hidden rounded-2xl border-2 border-white">
        <ul style={{ animation: "koba-spin 3.2s cubic-bezier(.15,.85,.25,1) forwards" }}>
          {reel.map((k, i) => (
            <li key={i} className="flex h-12 items-center justify-center font-display text-xl font-bold" style={{ height: "3rem" }}>
              {k}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-sm">
        <span className="font-semibold">{box.winner}</span> got the <span className="font-semibold text-koba-green">{box.kit}</span> kit.
      </p>
    </section>
  );
}

function SpotInput({ name, label, value, hint }: { name: SpotField; label: string; value: string; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <input name={name} defaultValue={value} className="field font-mono text-sm" placeholder="1203.5, 22.1, -540.8" />
    </Field>
  );
}

const fmt = (v: { x: number; y: number; z: number } | null | undefined) => (v ? `${v.x}, ${v.y}, ${v.z}` : "");

async function EventForm({
  guildId,
  serverId,
  e,
  q,
  link,
  currencies,
  monuments,
}: {
  guildId: string;
  serverId: string;
  e: GameEvent | null;
  q: Search;
  link: (p: Record<string, string>) => string;
  currencies: { id: string; name: string }[];
  monuments: string[];
}) {
  const preset = EVENT_PRESETS.find((p) => p.id === q.preset)?.input;
  const base = (e ?? preset ?? {}) as Partial<GameEvent> & { settings?: unknown; prizes?: unknown };
  const type = EVENT_TYPES.find((t) => t.id === (q.type ?? e?.type))?.id ?? (e?.type ?? "kotr");
  const info = eventTypeInfo(type);
  const s = eventSettings(base.settings);
  const prizes = prizesOf(base.prizes);
  const spotVal = (f: SpotField) => q[f] ?? fmt(s[f]);
  const keep: Record<string, string> = { edit: e?.id ?? "new", type, ...(q.preset ? { preset: q.preset } : {}) };
  for (const f of SPOTS) if (spotVal(f)) keep[f] = spotVal(f);
  const grabs: { field: SpotField; label: string }[] = [
    ...(info.zone || type === "gun_game" || type === "aim_train" ? [{ field: "center" as const, label: info.zone ? "Grab zone centre" : "Grab arena spot" }] : []),
    ...(info.teams ? [{ field: "spawnA" as const, label: "Grab Red spawn" }, { field: "spawnB" as const, label: "Grab Blue spawn" }] : []),
    ...(type === "docked_cargo" ? [{ field: "spot" as const, label: "Grab dock spot" }] : []),
  ];
  const goal = (kind: string) => s.goals?.find((g) => g.kind === kind);
  const kills = goal("kills");
  const heli = goal("heli");
  const mon = goal("monument");
  const goalPrize = (g: { prize: { kitName?: string | null; amount?: number } } | undefined, name: string) => (
    <span className="grid grid-cols-2 gap-2">
      <input name={`${name}Kit`} defaultValue={g?.prize.kitName ?? ""} placeholder="Kit" className="field" aria-label="Kit prize" />
      <input name={`${name}Amount`} type="number" inputMode="numeric" min={0} defaultValue={g?.prize.amount || ""} placeholder="Money" className="field" aria-label="Money prize" />
    </span>
  );

  return (
    <section className="card space-y-4">
      <div className="flex items-center gap-2">
        <Link href={link({})} className="btn-ghost min-h-10" aria-label="Back">
          <Icon name="back" size={20} />
        </Link>
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">{e ? e.name : "New event"}</h2>
      </div>
      {!e ? (
        <nav className="flex flex-wrap gap-2" aria-label="Type">
          {EVENT_TYPES.map((t) => (
            <Link key={t.id} href={link({ edit: "new", type: t.id })} aria-current={t.id === type ? "page" : undefined} className={chip(t.id === type)}>
              {t.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <p className="text-sm text-soft">{info.blurb}</p>
      {grabs.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {grabs.map((g) => (
            <GrabSpot key={g.field} action={grabSpotAction.bind(null, guildId, serverId, { page: "events", field: g.field, params: keep })} label={g.label} />
          ))}
        </div>
      ) : null}
      <form action={saveEventAction.bind(null, guildId, serverId, e?.id ?? null)} className="space-y-4">
        <input type="hidden" name="type" value={type} />
        <Toggle name="enabled" label="On" defaultChecked={e?.enabled ?? true} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" hint="Players see it.">
            <input name="name" required maxLength={40} defaultValue={base.name ?? info.label} className="field" />
          </Field>
          <Field label="Players online to start" hint="Below this it's cancelled.">
            <input name="minPlayers" type="number" inputMode="numeric" min={1} max={100} defaultValue={base.minPlayers ?? 2} className="field" />
          </Field>
          {info.players && type !== "wipe_race" ? (
            <>
              <Field label="How players join">
                <Select name="joinEmote" defaultValue={base.joinEmote ?? ""} className="field">
                  <option value="">Everyone online is in</option>
                  {EMOTES.map((x) => (
                    <option key={x.id} value={x.id}>
                      Send: {x.group} · {x.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Time to join (seconds)">
                <input name="joinSec" type="number" inputMode="numeric" min={10} max={600} defaultValue={base.joinSec ?? 60} className="field" />
              </Field>
            </>
          ) : null}
          {!info.world && type !== "mystery_box" ? (
            <Field label="Length (minutes)" hint="Ends here if nobody has won yet.">
              <input name="durationMin" type="number" inputMode="numeric" min={1} max={1440} defaultValue={base.durationMin ?? 15} className="field" />
            </Field>
          ) : null}
          {info.players && !["gun_game", "mystery_box", "wipe_race"].includes(type) ? (
            <Field label="Kit at the start" hint="Kit name on your server. Empty = none.">
              <input name="kitName" maxLength={60} defaultValue={base.kitName ?? ""} className="field" />
            </Field>
          ) : null}
          {info.zone || type === "gun_game" || type === "aim_train" ? <SpotInput name="center" label={info.zone ? "Zone centre (x, y, z)" : "Arena spot (x, y, z)"} value={spotVal("center")} hint={info.zone ? undefined : "Optional: players are sent here at the start."} /> : null}
          {info.zone ? (
            <Field label="Zone size (metres from the centre)">
              <input name="radius" type="number" min={5} max={300} defaultValue={s.radius ?? 25} className="field" />
            </Field>
          ) : null}
          {info.teams ? (
            <>
              <SpotInput name="spawnA" label="Red team spawn" value={spotVal("spawnA")} />
              <SpotInput name="spawnB" label="Blue team spawn" value={spotVal("spawnB")} />
            </>
          ) : null}
          {["ctz", "tdm", "scrims"].includes(type) ? (
            <Field label={type === "ctz" ? "Points to win (1 per 5 s in the zone)" : type === "tdm" ? "Team kills to win" : "Rounds to win"}>
              <input name="target" type="number" inputMode="numeric" min={1} max={1000} defaultValue={s.target ?? 10} className="field" />
            </Field>
          ) : null}
          {type === "crazy_cargo" ? (
            <Field label="Cargo ships">
              <input name="count" type="number" inputMode="numeric" min={1} max={5} defaultValue={s.count ?? 3} className="field" />
            </Field>
          ) : null}
          {type === "docked_cargo" ? <SpotInput name="spot" label="Dock spot (x, y, z)" value={spotVal("spot")} /> : null}
        </div>
        {type === "gun_game" ? (
          <Field label="Kits, one per level" hint="Kit names on your server, in order. Players start on the first; a kill with the last one wins.">
            <textarea name="levels" rows={5} defaultValue={(s.levels ?? []).join("\n")} className="field font-mono text-sm" placeholder={"gg-pistol\ngg-smg\ngg-ak"} />
          </Field>
        ) : null}
        {type === "mystery_box" ? (
          <Field label="Kits in the box" hint="One per line. KOBA spins and picks one for one player.">
            <textarea name="kits" rows={5} defaultValue={(s.kits ?? []).join("\n")} className="field font-mono text-sm" placeholder={"starter\npvp\nraid"} />
          </Field>
        ) : null}

        {type === "wipe_race" ? (
          <fieldset className="space-y-3 rounded-2xl border border-line p-3">
            <legend className="px-1 text-sm font-semibold">Race goals (first to each wins its prize)</legend>
            <Toggle name="goalKills" label="First to a number of kills" defaultChecked={!!kills} />
            <span className="grid grid-cols-3 gap-2">
              <input name="goalKillsCount" type="number" min={1} max={500} defaultValue={kills?.kind === "kills" ? kills.count : 10} className="field" aria-label="Kills" />
              <span className="col-span-2">{goalPrize(kills, "goalKills")}</span>
            </span>
            <Toggle name="goalHeli" label="First to take down the patrol heli" defaultChecked={!!heli} />
            {goalPrize(heli, "goalHeli")}
            <Toggle name="goalMonument" label="First to reach a monument and send an emote there" defaultChecked={!!mon} />
            <span className="grid gap-2 sm:grid-cols-2">
              <Select name="goalMonumentName" defaultValue={mon?.kind === "monument" ? mon.monument : (monuments[0] ?? "")} className="field">
                {monuments.length ? null : <option value="">Read monuments on the server page first</option>}
                {monuments.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
              <Select name="goalMonumentEmote" defaultValue={mon?.kind === "monument" ? mon.emote : EMOTES[0]!.id} className="field">
                {EMOTES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.group} · {x.label}
                  </option>
                ))}
              </Select>
            </span>
            {goalPrize(mon, "goalMonument")}
          </fieldset>
        ) : null}

        <fieldset className="space-y-3 rounded-2xl border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Prizes</legend>
          <Field label="Money prizes are paid in">
            <Select name="currencyId" defaultValue={prizes[0]?.currencyId ?? s.goals?.[0]?.prize.currencyId ?? currencies[0]?.id ?? ""} className="field">
              <option value="">No money prizes</option>
              {currencies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          {type !== "wipe_race" && info.players && type !== "mystery_box"
            ? [1, 2, 3].map((place) => {
                const p = prizes.find((x) => x.place === place);
                return (
                  <div key={place} className="grid grid-cols-[3rem_1fr_1fr] items-center gap-2">
                    <span className="font-display font-bold">{place === 1 ? "1st" : place === 2 ? "2nd" : "3rd"}</span>
                    <input name={`p${place}Kit`} defaultValue={p?.kitName ?? ""} placeholder="Kit" className="field" aria-label={`Place ${place} kit`} />
                    <input name={`p${place}Amount`} type="number" inputMode="numeric" min={0} defaultValue={p?.amount || ""} placeholder="Money" className="field" aria-label={`Place ${place} money`} />
                  </div>
                );
              })
            : null}
          {info.teams ? <p className="text-xs text-muted">Team events give the 1st prize to everyone on the winning team.</p> : null}
          {type === "mystery_box" ? <p className="text-xs text-muted">The kit from the box is the prize.</p> : null}
        </fieldset>

        <fieldset className="space-y-3 rounded-2xl border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Start automatically</legend>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <label key={d} className="flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
                <input type="checkbox" name="days" value={i} defaultChecked={(base.days ?? []).includes(i)} className="size-5 accent-koba-red" />
                {d}
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Times" hint="24-hour, comma separated, e.g. 18:00, 21:30. No days ticked = every day. Empty = only by hand.">
              <input name="times" defaultValue={(base.times ?? []).join(", ")} className="field" placeholder="18:00, 21:30" />
            </Field>
            <Field label="Time zone" hint="e.g. America/New_York or Europe/London.">
              <input name="timeZone" defaultValue={base.timeZone ?? "UTC"} className="field" />
            </Field>
          </div>
        </fieldset>
        <button className="btn-primary w-full sm:w-auto">Save event</button>
      </form>
      {e ? (
        <form action={deleteEventAction.bind(null, guildId, serverId, e.id)}>
          <ConfirmButton className="btn-ghost text-koba-red" message={`Delete ${e.name}?`}>
            Delete
          </ConfirmButton>
        </form>
      ) : null}
      {type === "wipe_race" && mon?.kind === "monument" ? <p className="text-xs text-muted">Monument goal: {raceGoalLabel(mon)}. Emote: {emoteLabel(mon.emote)}.</p> : null}
    </section>
  );
}
