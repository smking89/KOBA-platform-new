import Link from "next/link";
import { CONTROL_SETTINGS, controlSettings, getModeration, getServerControls, prisma, prisonSpot, prisoners, releaseSpot } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import {
  jailAction,
  listTeamsAction,
  releaseAction,
  saveAfkAction,
  savePrisonAction,
  saveRaidAction,
  saveTeamsAction,
  spotFromPlayerAction,
} from "../moderation-actions";

export const metadata = { title: "In-game moderation" };

const SAVED: Record<string, string> = {
  prison: "Prison saved.",
  spot: "KOBA is asking the console for that player's position. Refresh in a few seconds.",
  jailed: "Sent to prison. If they're offline, it starts when they join.",
  released: "Released. KOBA lets them out within a few seconds.",
  afk: "AFK kicks saved.",
  teams: "Team settings saved and sent to the server.",
  teamlist: "Asking the server for its teams. Refresh in a few seconds.",
  raid: "Raid alerts saved.",
};

type Search = { server?: string; saved?: string; error?: string };
const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
const pos = (p: { x: number; y: number; z: number } | null) => (p ? `${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}` : "not set");

export default async function ModerationPage({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<Search> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const header = <PageHeader title="In-game moderation" subtitle="Prison, AFK kicks, team size and RF raid alerts." />;
  if (!servers.length) {
    return (
      <>
        {header}
        <Empty>Add a game server first, under Servers.</Empty>
      </>
    );
  }
  const s = servers.find((x) => x.id === q.server) ?? servers[0]!;
  const [m, jailed, controls, teamRun, subs] = await Promise.all([
    getModeration(s.id),
    prisoners(s.id),
    getServerControls(s.id),
    prisma.serverControlRun.findFirst({ where: { serverId: s.id, label: "Teams" }, orderBy: { createdAt: "desc" } }),
    prisma.raidAlertSub.count({ where: { guildId } }),
  ]);
  const settings = controlSettings(controls?.settings);
  const prison = prisonSpot(m);
  const teamReply = teamRun ? ((Array.isArray(teamRun.results) ? teamRun.results : []) as { reply: string }[])[0]?.reply : null;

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
      <Notice saved={q.saved} error={q.error ?? m?.setSpotError ?? undefined} map={SAVED} />

      {/* Prison */}
      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <Icon name="lock" size={24} active={!!prison} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">Prison · {jailed.length}</h2>
        </div>
        <p className="text-sm text-soft">
          Build a prison anywhere, then set its spot here. KOBA moves the player in, turns their Quick Chat off, and pulls them back if they leave or respawn. Staff can also use Prison on the
          Discord staff panel.
        </p>
        {jailed.length ? (
          <ul className="space-y-2">
            {jailed.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{p.gamertag}</span>
                  <span className="block text-xs text-muted">
                    {p.until ? `Until ${p.until.toUTCString().slice(5, 22)} UTC` : "Until released"}
                    {p.jailedAt ? "" : " · waiting for them to join"}
                    {p.escapes ? ` · ${p.escapes} escape${p.escapes === 1 ? "" : "s"} stopped` : ""}
                    {p.reason ? ` · ${p.reason}` : ""}
                  </span>
                </span>
                <form action={releaseAction.bind(null, guildId, s.id, p.id)}>
                  <button className="btn-ghost min-h-10 text-sm">
                    <Icon name="unlock" size={16} /> Release
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
        <form action={jailAction.bind(null, guildId, s.id)} className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-[1fr_8rem_1fr_auto] sm:items-end">
          <Field label="Gamertag">
            <input name="gamertag" required maxLength={32} className="field" placeholder="Exactly as in game" />
          </Field>
          <Field label="Minutes" hint="0 = until released">
            <input name="minutes" type="number" inputMode="numeric" min={0} max={10080} defaultValue={15} className="field" />
          </Field>
          <Field label="Reason (players see it)">
            <input name="reason" maxLength={120} className="field" />
          </Field>
          <button className="btn-primary min-h-12" disabled={!prison}>
            Send to prison
          </button>
        </form>

        <form action={savePrisonAction.bind(null, guildId, s.id)} className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-semibold">Prison spot · {pos(prison)}</legend>
            <div className="grid grid-cols-3 gap-2">
              <input name="prisonX" inputMode="decimal" defaultValue={fmt(m?.prisonX)} placeholder="x" className="field" aria-label="Prison x" />
              <input name="prisonY" inputMode="decimal" defaultValue={fmt(m?.prisonY)} placeholder="y (height)" className="field" aria-label="Prison y" />
              <input name="prisonZ" inputMode="decimal" defaultValue={fmt(m?.prisonZ)} placeholder="z" className="field" aria-label="Prison z" />
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="How far they may walk (metres)" hint="Further than this and KOBA brings them back.">
              <input name="prisonRadius" type="number" inputMode="numeric" min={3} max={200} defaultValue={m?.prisonRadius ?? 15} className="field" />
            </Field>
            <Field label="When they're released">
              <Select name="releaseMode" defaultValue={m?.releaseMode ?? "respawn"} className="field">
                <option value="respawn">Respawn (bed or beach)</option>
                <option value="spot">Move to the release spot</option>
              </Select>
            </Field>
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-semibold">Release spot · {pos(releaseSpot(m))}</legend>
            <div className="grid grid-cols-3 gap-2">
              <input name="releaseX" inputMode="decimal" defaultValue={fmt(m?.releaseX)} placeholder="x" className="field" aria-label="Release x" />
              <input name="releaseY" inputMode="decimal" defaultValue={fmt(m?.releaseY)} placeholder="y (height)" className="field" aria-label="Release y" />
              <input name="releaseZ" inputMode="decimal" defaultValue={fmt(m?.releaseZ)} placeholder="z" className="field" aria-label="Release z" />
            </div>
          </fieldset>
          <Toggle name="prisonMuteChat" label="Turn Quick Chat off while in prison" defaultChecked={m?.prisonMuteChat ?? true} />
          <button className="btn-primary w-full sm:w-auto">Save prison</button>
        </form>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["prison", "release"] as const).map((kind) => (
            <form key={kind} action={spotFromPlayerAction.bind(null, guildId, s.id, kind)} className="space-y-2 rounded-2xl border border-line p-3">
              <Field label={`Use a player's position as the ${kind} spot`} hint="Stand there in game, then type your gamertag. You must be online.">
                <input name="gamertag" required maxLength={32} className="field" placeholder="Your gamertag" />
              </Field>
              <button className="btn-ghost min-h-10 text-sm">
                <Icon name="map" size={16} /> Set from player
              </button>
            </form>
          ))}
        </div>
        {m?.setSpotFrom ? <p className="text-xs text-muted">Asking the console where {m.setSpotFrom} is…</p> : null}
      </section>

      {/* AFK */}
      <form action={saveAfkAction.bind(null, guildId, s.id)} className="card mt-4 space-y-3">
        <div className="flex items-center gap-2">
          <Icon name="clock" size={24} active={m?.afkEnabled} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">AFK kicks</h2>
        </div>
        <p className="text-sm text-soft">KOBA checks where each player is every minute. Anyone who hasn&apos;t moved for the set time gets a warning, then a kick. Players in prison are skipped.</p>
        <Toggle name="afkEnabled" label="Kick AFK players" defaultChecked={m?.afkEnabled ?? false} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Kick after (minutes)">
            <input name="afkMinutes" type="number" inputMode="numeric" min={3} max={240} defaultValue={m?.afkMinutes ?? 20} className="field" />
          </Field>
          <Field label="Only when this many players are online" hint="0 = always. Use it to kick only when the server is nearly full.">
            <input name="afkMinPlayers" type="number" inputMode="numeric" min={0} max={500} defaultValue={m?.afkMinPlayers ?? 0} className="field" />
          </Field>
        </div>
        <Toggle name="afkWarn" label="Warn them first in chat" defaultChecked={m?.afkWarn ?? true} />
        <Field label="Never kick" hint="Gamertags, one per line (staff, streamers).">
          <textarea name="afkExempt" rows={3} defaultValue={(m?.afkExempt ?? []).join("\n")} className="field" />
        </Field>
        <button className="btn-primary w-full sm:w-auto">Save AFK kicks</button>
      </form>

      {/* Teams */}
      <section className="card mt-4 space-y-3">
        <div className="flex items-center gap-2">
          <Icon name="users" size={24} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">Team size</h2>
        </div>
        <p className="text-sm text-soft">The game itself stops bigger teams. KOBA sends these with your Server controls, so they come back after a wipe too.</p>
        <form action={saveTeamsAction.bind(null, guildId, s.id)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {CONTROL_SETTINGS.filter((x) => x.group === "teams").map((x) => (
              <Field key={x.id} label={x.label} hint={`${x.hint ? `${x.hint} ` : ""}Game default: ${x.kind === "toggle" ? (x.def ? "on" : "off") : x.def}.`}>
                {x.kind === "toggle" ? (
                  <Select name={x.id} defaultValue={settings[x.id] === undefined ? "" : String(settings[x.id])} className="field">
                    <option value="">Leave as is</option>
                    <option value="1">On</option>
                    <option value="0">Off</option>
                  </Select>
                ) : (
                  <input name={x.id} type="number" inputMode="numeric" min={x.min} max={x.max} defaultValue={settings[x.id] ?? ""} placeholder={String(x.def)} className="field" />
                )}
              </Field>
            ))}
          </div>
          <button className="btn-primary w-full sm:w-auto">Save and send</button>
        </form>
        <form action={listTeamsAction.bind(null, guildId, s.id)}>
          <button className="btn-ghost min-h-10 text-sm">
            <Icon name="users" size={16} /> Show every team now
          </button>
        </form>
        {teamRun ? (
          <div className="rounded-2xl border border-line p-3">
            <p className="mb-1 text-xs text-muted">
              Teams · {teamRun.createdAt.toUTCString().slice(5, 22)} UTC · {teamRun.status === "done" ? "answer below" : teamRun.status}
            </p>
            {teamReply ? <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-mono text-xs">{teamReply}</pre> : null}
          </div>
        ) : null}
      </section>

      {/* Raid alerts */}
      <form action={saveRaidAction.bind(null, guildId, s.id)} className="card mt-4 space-y-3">
        <div className="flex items-center gap-2">
          <Icon name="raid" size={24} active={m?.raidAlerts} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">RF raid alerts · {subs} player{subs === 1 ? "" : "s"}</h2>
        </div>
        <p className="text-sm text-soft">
          Players wire a sensor to an RF broadcaster at their base and add its frequency in Discord (/menu, Raid alerts). When the sensor powers the broadcaster, KOBA DMs them the grid. The
          in-game and channel messages are off by default because they show where the base is (Messages, Raids).
        </p>
        <Toggle name="raidAlerts" label="Raid alerts are on" defaultChecked={m?.raidAlerts ?? false} />
        <Field label="Quiet time after an alert (minutes)" hint="So one raid doesn't send dozens of DMs.">
          <input name="raidCooldownMin" type="number" inputMode="numeric" min={1} max={120} defaultValue={m?.raidCooldownMin ?? 5} className="field" />
        </Field>
        <button className="btn-primary w-full sm:w-auto">Save raid alerts</button>
        {m?.rfLastAt ? (
          <details className="rounded-2xl border border-line p-3 text-xs">
            <summary className="cursor-pointer text-muted">Last answer from the server ({m.rfLastAt.toUTCString().slice(5, 22)} UTC)</summary>
            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap font-mono">{m.rfLastReply || "(empty: no broadcaster has power)"}</pre>
          </details>
        ) : null}
      </form>
      <p className="mt-4 text-xs text-muted">
        Kick, ban and mute are on the Discord staff panel. Strikes and blacklists are under{" "}
        <Link href={`/dashboard/${guildId}/strikes`} className="underline">
          Strikes
        </Link>
        . What players see is under Messages &gt; Moderation.
      </p>
    </>
  );
}

const chip = (on: boolean) => `inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-sm ${on ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`;
