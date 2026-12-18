import Link from "next/link";
import {
  BAN_OPTIONS,
  BAN_PRESETS,
  CONSOLE_ITEMS,
  CONTROL_SETTINGS,
  MODIFIER_TYPES,
  QUICK_ACTIONS,
  TERRAIN_BOOT_NOTE,
  controlBans,
  controlModifiers,
  controlPresets,
  controlSettings,
  getItem,
  getServerControls,
  prisma,
  recentControlRuns,
  type ControlGroup,
  type ControlSetting,
  type QuickAction,
} from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon, type IconName } from "@/components/Icon";
import { Select } from "@/components/Select";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Notice } from "../staff/ui";
import { applyAction, quickAction, resetAction, saveBansAction, saveModifiersAction, saveReapplyAction, saveSettingsAction } from "../controls-actions";

export const metadata = { title: "Server controls" };

const SAVED: Record<string, string> = {
  settings: "Saved. Press Apply to send it to the server.",
  modifiers: "Item modifiers saved. Press Apply to send them.",
  bans: "Item bans saved. Press Apply to send them.",
  reapply: "Re-apply saved.",
  applied: "Sending to the server now. The answers show under Recent within a few seconds.",
  sent: "Sent. The answer shows under Recent within a few seconds.",
  reset: "Putting the game's defaults back now.",
};

const GROUPS: { id: ControlGroup; title: string; icon: IconName; text: string }[] = [
  { id: "rates", title: "Gather and smelt rates", icon: "resources", text: "Most rates are capped at 3x by the game." },
  { id: "time", title: "Time of day", icon: "clock", text: "Day and night length in real minutes." },
  { id: "world", title: "World", icon: "map", text: "Radiation, events, decay and building." },
];

const ACTION_ICON: Record<QuickAction["icon"], IconName> = {
  sun: "clock",
  moon: "clock",
  clock: "clock",
  save: "save",
  plane: "gift",
  ship: "anchor",
  heli: "target",
  info: "pulse",
  pause: "pause",
  play: "play",
};

const EMPTY_ROWS = 3;
type Search = { server?: string; saved?: string; error?: string };

export default async function ServerControlsPage({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<Search> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const header = <PageHeader title="Server controls" subtitle="Gather and smelt rates, time of day, item bans and one-tap actions, sent to your server by KOBA." />;
  if (!servers.length) {
    return (
      <>
        {header}
        <Empty>Add a game server first, under Servers.</Empty>
      </>
    );
  }
  const s = servers.find((x) => x.id === q.server) ?? servers[0]!;
  const [c, runs] = await Promise.all([getServerControls(s.id), recentControlRuns(s.id)]);
  const settings = controlSettings(c?.settings);
  const mods = controlModifiers(c?.modifiers);
  const bans = controlBans(c?.bans);
  const presets = controlPresets(c?.banPresets);
  const unsent = !!c && (!c.lastAppliedAt || c.updatedAt.getTime() - c.lastAppliedAt.getTime() > 2000);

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

      <section className="card mb-4 flex flex-wrap items-center gap-3">
        <Icon name="servers" size={24} active={!unsent} />
        <p className="min-w-0 flex-1 text-sm">
          <span className="block font-semibold">{s.name}</span>
          <span className="block text-xs text-muted">
            {c?.lastAppliedAt ? `Last sent ${c.lastAppliedAt.toUTCString().replace(" GMT", " UTC")}` : "Nothing sent yet"}
            {unsent ? " · you have saved changes not sent yet" : ""}
          </span>
        </p>
        <form action={applyAction.bind(null, guildId, s.id)}>
          <button className="btn-primary min-h-10">
            <Icon name="play" size={16} /> Apply to server
          </button>
        </form>
      </section>

      <QuickActions guildId={guildId} serverId={s.id} />

      <form action={saveSettingsAction.bind(null, guildId, s.id)} className="mt-4 space-y-4">
        {GROUPS.map((g) => (
          <section key={g.id} className="card space-y-3">
            <div className="flex items-center gap-2">
              <Icon name={g.icon} size={24} />
              <h2 className="flex-1 font-display text-lg font-bold title-shadow">{g.title}</h2>
            </div>
            <p className="text-sm text-soft">{g.text} Leave a box empty and KOBA won&apos;t touch that setting.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {CONTROL_SETTINGS.filter((x) => x.group === g.id).map((x) => (
                <SettingInput key={x.id} s={x} value={settings[x.id]} />
              ))}
            </div>
          </section>
        ))}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" name="apply" value="1">
            Save and apply
          </button>
          <button className="btn-ghost">Save only</button>
        </div>
      </form>

      <ItemPicker />
      <ModifiersCard guildId={guildId} serverId={s.id} mods={mods} />
      <BansCard guildId={guildId} serverId={s.id} bans={bans} presets={presets} />

      <form action={saveReapplyAction.bind(null, guildId, s.id)} className="card mt-4 space-y-3">
        <div className="flex items-center gap-2">
          <Icon name="reset" size={24} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">Keep them set</h2>
        </div>
        <p className="text-sm text-soft">Your host&apos;s settings page can put some of these back after a restart or wipe. KOBA can send everything again for you.</p>
        <Toggle name="reapplyAfterWipe" label="Send again after each wipe" defaultChecked={c?.reapplyAfterWipe ?? true} />
        <Field label="Also send again every (hours)" hint="0 = off. Good if your server restarts every day.">
          <input name="reapplyEveryHours" type="number" inputMode="numeric" min={0} max={168} defaultValue={c?.reapplyEveryHours ?? 0} className="field" />
        </Field>
        <button className="btn-primary w-full sm:w-auto">Save</button>
      </form>

      <section className="card mt-4 space-y-3">
        <div className="flex items-center gap-2">
          <Icon name="seed" size={24} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">Terrain</h2>
        </div>
        <p className="text-sm text-soft">{TERRAIN_BOOT_NOTE}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/tools/terrain" className={chip(false)}>
            <Icon name="map" size={16} /> Terrain settings
          </Link>
          <Link href="/maps/builder" className={chip(false)}>
            <Icon name="edit" size={16} /> Map builder
          </Link>
          <Link href="/maps" className={chip(false)}>
            <Icon name="seed" size={16} /> KOBA Maps
          </Link>
        </div>
      </section>

      <Recent runs={runs} />

      {c ? (
        <form action={resetAction.bind(null, guildId, s.id)} className="mt-4">
          <ConfirmButton className="btn-ghost text-koba-red" message="Put every setting KOBA changed back to the game's default, and remove KOBA's item modifiers and bans?">
            Reset to game defaults
          </ConfirmButton>
        </form>
      ) : null}
      <p className="mt-4 text-xs text-muted">
        Timed changes, like 2x weekends, go in{" "}
        <Link href={`/dashboard/${guildId}/automations`} className="underline">
          Automation
        </Link>{" "}
        as console steps. Marked “not checked yet”: the command isn&apos;t in the RCE docs and is being tried on the beta server.
      </p>
    </>
  );
}

const chip = (on: boolean) => `inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-sm ${on ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`;

const Unchecked = () => <span className="ml-1 rounded-full border border-koba-gold/60 px-2 text-[11px] font-normal text-koba-gold">not checked yet</span>;

function SettingInput({ s, value }: { s: ControlSetting; value?: number }) {
  const label = `${s.label}${s.unit ? ` (${s.unit})` : ""}`;
  const hint = `${s.hint ? `${s.hint} ` : ""}Game default: ${s.kind === "toggle" ? (s.def ? "on" : "off") : s.def}.`;
  if (s.kind === "toggle") {
    return (
      <Field label={label} hint={hint}>
        <Select name={s.id} defaultValue={value === undefined ? "" : String(value)} className="field">
          <option value="">Leave as is</option>
          <option value="1">On</option>
          <option value="0">Off</option>
        </Select>
      </Field>
    );
  }
  return (
    <Field label={label} hint={hint}>
      <input name={s.id} type="number" inputMode="decimal" min={s.min} max={s.max} step={s.step ?? 1} defaultValue={value ?? ""} placeholder={String(s.def)} className="field" />
    </Field>
  );
}

function QuickActions({ guildId, serverId }: { guildId: string; serverId: string }) {
  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <Icon name="terminal" size={24} />
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Quick actions</h2>
      </div>
      <p className="text-sm text-soft">One tap, sent straight away.</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {QUICK_ACTIONS.map((a) => (
          <form key={a.id} action={quickAction.bind(null, guildId, serverId, a.id)}>
            <button className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-line px-3 text-left text-sm hover:border-white" title={a.commands.join("; ")}>
              <Icon name={ACTION_ICON[a.icon]} size={20} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {a.label}
                  {a.checked === "unverified" ? <Unchecked /> : null}
                </span>
                {a.hint ? <span className="block text-xs text-muted">{a.hint}</span> : null}
              </span>
            </button>
          </form>
        ))}
      </div>
    </section>
  );
}

/** One shared list for the item boxes below, so typing a name suggests console items. */
function ItemPicker() {
  return (
    <datalist id="control-items">
      {CONSOLE_ITEMS.map((i) => (
        <option key={i.shortname} value={i.shortname}>
          {i.name}
        </option>
      ))}
    </datalist>
  );
}

function ModifiersCard({ guildId, serverId, mods }: { guildId: string; serverId: string; mods: ReturnType<typeof controlModifiers> }) {
  const rows = [...mods, ...Array.from({ length: EMPTY_ROWS }, () => null)];
  return (
    <form action={saveModifiersAction.bind(null, guildId, serverId)} className="card mt-4 space-y-3">
      <div className="flex items-center gap-2">
        <Icon name="items" size={24} />
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Item rates · {mods.length}</h2>
      </div>
      <p className="text-sm text-soft">A rate for one item only, like 3x sulfur ore or faster crafting for rockets. Clear the item box to remove a row.</p>
      <ul className="space-y-2">
        {rows.map((m, i) => (
          <li key={i} className="grid gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[1fr_12rem_7rem]">
            <input name="modItem" list="control-items" defaultValue={m?.item ?? ""} placeholder="Item, e.g. sulfur.ore" className="field" aria-label="Item" autoComplete="off" />
            <Select name="modType" defaultValue={m?.type ?? "gather"} className="field" aria-label="What changes">
              {MODIFIER_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
            <input name="modValue" type="number" inputMode="decimal" min={0} step={0.1} defaultValue={m?.value ?? ""} placeholder="2" className="field" aria-label="Value" />
            {m ? <span className="text-xs text-muted sm:col-span-3">{getItem(m.item)?.name ?? m.item}</span> : null}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{MODIFIER_TYPES.filter((t) => "hint" in t).map((t) => `${t.label}: ${(t as { hint: string }).hint}`).join(" · ")}</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" name="apply" value="1">
          Save and apply
        </button>
        <button className="btn-ghost">Save only</button>
      </div>
    </form>
  );
}

function BansCard({ guildId, serverId, bans, presets }: { guildId: string; serverId: string; bans: ReturnType<typeof controlBans>; presets: string[] }) {
  const rows = [...bans, ...Array.from({ length: EMPTY_ROWS }, () => null)];
  return (
    <form action={saveBansAction.bind(null, guildId, serverId)} className="card mt-4 space-y-3">
      <div className="flex items-center gap-2">
        <Icon name="lock" size={24} />
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Item bans · {bans.length}</h2>
      </div>
      <p className="text-sm text-soft">Stop an item being crafted, researched or found in loot. Clear the item box to unban it. Crates need to respawn before an unban shows.</p>
      <ul className="space-y-2">
        {rows.map((b, i) => (
          <li key={i} className="space-y-2 rounded-2xl border border-line p-3">
            <input type="hidden" name="banRow" value={i} />
            <input name={`banItem-${i}`} list="control-items" defaultValue={b?.item ?? ""} placeholder="Item, e.g. rifle.ak" className="field" aria-label="Item" autoComplete="off" />
            <div className="flex flex-wrap gap-2">
              {BAN_OPTIONS.map((o) => (
                <label key={o.id} className="flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
                  <input type="checkbox" name={`banOpt-${i}`} value={o.id} defaultChecked={b ? b.options.includes(o.id) : o.id === "NoCrafting"} className="size-5 accent-koba-red" />
                  {o.label}
                </label>
              ))}
            </div>
            {b ? <span className="block text-xs text-muted">{getItem(b.item)?.name ?? b.item}</span> : null}
          </li>
        ))}
      </ul>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold">Tech tree locks</legend>
        <div className="flex flex-wrap gap-2">
          {BAN_PRESETS.map((p) => (
            <label key={p.id} className="flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
              <input type="checkbox" name="preset" value={p.id} defaultChecked={presets.includes(p.id)} className="size-5 accent-koba-red" />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" name="apply" value="1">
          Save and apply
        </button>
        <button className="btn-ghost">Save only</button>
      </div>
    </form>
  );
}

function Recent({ runs }: { runs: Awaited<ReturnType<typeof recentControlRuns>> }) {
  if (!runs.length) return null;
  return (
    <section className="card mt-4 space-y-3">
      <div className="flex items-center gap-2">
        <Icon name="check" size={24} />
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Recent</h2>
      </div>
      <ul className="space-y-2">
        {runs.map((r) => {
          const results = (Array.isArray(r.results) ? r.results : []) as { command: string; reply: string; ok: boolean }[];
          const failed = results.filter((x) => !x.ok).length;
          const status = r.status === "queued" ? "Waiting" : r.status === "sending" ? "Sending" : r.status === "failed" ? "Couldn't send" : failed ? `Sent, ${failed} failed` : "Sent";
          return (
            <li key={r.id} className="rounded-2xl border border-line p-3 text-sm">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                  <Icon name={r.status === "failed" || failed ? "warning" : r.status === "done" ? "check" : "clock"} size={18} />
                  <span className="flex-1 font-semibold">{r.label}</span>
                  <span className="text-xs text-muted">
                    {status} · {r.commands.length} command{r.commands.length === 1 ? "" : "s"} · {r.createdAt.toUTCString().slice(5, 22)} UTC
                  </span>
                </summary>
                <ol className="mt-2 space-y-1 font-mono text-xs">
                  {r.commands.map((cmd, i) => {
                    const res = results[i];
                    return (
                      <li key={i} className="break-all">
                        <span className={res && !res.ok ? "text-koba-red" : ""}>{cmd}</span>
                        {res?.reply ? <span className="block whitespace-pre-wrap text-muted">{res.reply}</span> : null}
                      </li>
                    );
                  })}
                </ol>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
