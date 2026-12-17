import Link from "next/link";
import { CHAT_RULES, EMOTES, SPAWNABLES, emoteLabel, itemsForGuild, monumentLabels, pointPositions, prisma, timeLeft } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildRoles } from "@/lib/discord";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { ItemPicker } from "@/components/ItemPicker";
import { Select } from "@/components/Select";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Notice } from "../staff/ui";
import { GrabSpot } from "@/components/GrabSpot";
import {
  deleteBindAction,
  deleteHomeAction,
  deletePointAction,
  deletePortalAction,
  deleteRideAction,
  resetCooldownAction,
  saveBindAction,
  saveCombatAction,
  saveHomeAction,
  savePointAction,
  savePortalAction,
  saveRideAction,
} from "../travel-actions";
import { grabSpotAction } from "../travel-actions";

export const metadata = { title: "Teleports and binds" };

type Tab = "home" | "teleports" | "binds" | "rides" | "portals" | "combat" | "cooldowns";
const TABS: { id: Tab; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "teleports", label: "Teleport points" },
  { id: "binds", label: "Emote binds" },
  { id: "rides", label: "Dial-a-Ride" },
  { id: "portals", label: "Portals" },
  { id: "combat", label: "Combat Lock and team" },
  { id: "cooldowns", label: "Cooldowns" },
];
const ACTIONS = [
  { id: "kit", label: "Give a kit" },
  { id: "items", label: "Give items" },
  { id: "spawn", label: "Spawn something" },
  { id: "command", label: "Run commands" },
] as const;
const SAVED: Record<string, string> = { home: "Home saved.", point: "Teleport point saved.", bind: "Bind saved.", ride: "Ride saved.", portal: "Portal saved.", combat: "Combat Lock and team teleport saved.", deleted: "Deleted.", reset: "Cooldowns cleared." };

type Search = { server?: string; tab?: string; edit?: string; action?: string; spot?: string; entry?: string; exit?: string; saved?: string; error?: string };
type Role = { id: string; name: string };
type TeleportPoint = Awaited<ReturnType<typeof prisma.teleportPoint.findMany>>[number];
type EmoteBind = Awaited<ReturnType<typeof prisma.emoteBind.findMany>>[number];
type RideVehicle = Awaited<ReturnType<typeof prisma.rideVehicle.findMany>>[number];
type Portal = Awaited<ReturnType<typeof prisma.portal.findMany>>[number];

export default async function Travel({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<Search> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" }, select: { id: true, name: true, monuments: true } });
  const header = <PageHeader title="Teleports and binds" subtitle="Players send a quick-chat message in game (an emote) to go home, travel to your teleport points or get a kit, items or a vehicle." />;
  if (!servers.length) {
    return (
      <>
        {header}
        <Empty>Add a game server first, under Servers.</Empty>
      </>
    );
  }
  const s = servers.find((x) => x.id === q.server) ?? servers[0]!;
  const tab: Tab = TABS.some((t) => t.id === q.tab) ? (q.tab as Tab) : "home";
  const roles = await getGuildRoles(guildId);
  const monuments = monumentLabels(s.monuments);
  const link = (p: Record<string, string>) => `?${new URLSearchParams({ server: s.id, ...p })}`;

  return (
    <>
      {header}
      {servers.length > 1 ? (
        <nav className="mb-3 flex flex-wrap gap-2" aria-label="Server">
          {servers.map((x) => (
            <Link key={x.id} href={`?server=${x.id}&tab=${tab}`} aria-current={x.id === s.id ? "page" : undefined} className={chip(x.id === s.id)}>
              {x.name}
            </Link>
          ))}
        </nav>
      ) : null}
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Sections">
        {TABS.map((t) => (
          <Link key={t.id} href={link({ tab: t.id })} aria-current={t.id === tab ? "page" : undefined} className={chip(t.id === tab)}>
            {t.label}
          </Link>
        ))}
      </nav>
      <Notice saved={q.saved} error={q.error} map={SAVED} />
      {q.spot ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="map" size={18} className="text-koba-green" /> Spot grabbed: {q.spot}. It's added to the form below; save to keep it.
        </p>
      ) : null}
      {tab === "home" ? <HomeTab guildId={guildId} serverId={s.id} roles={roles} monuments={monuments} /> : null}
      {tab === "teleports" ? <PointsTab guildId={guildId} serverId={s.id} roles={roles} monuments={monuments} q={q} link={link} /> : null}
      {tab === "binds" ? <BindsTab guildId={guildId} serverId={s.id} roles={roles} monuments={monuments} q={q} link={link} /> : null}
      {tab === "rides" ? <RidesTab guildId={guildId} serverId={s.id} roles={roles} monuments={monuments} q={q} link={link} /> : null}
      {tab === "portals" ? <PortalsTab guildId={guildId} serverId={s.id} roles={roles} q={q} link={link} /> : null}
      {tab === "combat" ? <CombatTab guildId={guildId} serverId={s.id} roles={roles} /> : null}
      {tab === "cooldowns" ? <CooldownsTab guildId={guildId} serverId={s.id} /> : null}
      <p className="mt-4 text-xs text-muted">
        What players see in game for each of these is under{" "}
        <Link href={`/dashboard/${guildId}/messages/travel`} className="underline">
          Messages
        </Link>
        . Players need their gamertag linked in Discord for role-only and paid options.
      </p>
    </>
  );
}

const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${on ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`;

function EmoteSelect({ name, value }: { name: string; value?: string }) {
  return (
    <Select name={name} defaultValue={value ?? EMOTES[0]!.id} className="field">
      {EMOTES.map((e) => (
        <option key={e.id} value={e.id}>
          {e.group} · {e.label}
        </option>
      ))}
    </Select>
  );
}

function ChatSelect({ name, value }: { name: string; value?: string }) {
  return (
    <Select name={name} defaultValue={value ?? "any"} className="field">
      {CHAT_RULES.map((c) => (
        <option key={c.id} value={c.id}>
          {c.label}
        </option>
      ))}
    </Select>
  );
}

function RoleSelect({ name, value, roles, none }: { name: string; value?: string | null; roles: Role[]; none: string }) {
  return (
    <Select name={name} defaultValue={value ?? ""} className="field">
      <option value="">{none}</option>
      {roles.map((r) => (
        <option key={r.id} value={r.id}>
          @{r.name}
        </option>
      ))}
    </Select>
  );
}

function MonumentChecks({ name, picked, monuments, legend }: { name: string; picked: string[]; monuments: string[]; legend: string }) {
  return (
    <fieldset className="space-y-2 rounded-2xl border border-line p-3">
      <legend className="px-1 text-sm font-semibold">{legend}</legend>
      {monuments.length === 0 ? <p className="text-xs text-muted">No monuments read yet. Open the server page and press Read monuments.</p> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {monuments.map((m) => (
          <label key={m} className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" name={name} value={m} defaultChecked={picked.includes(m)} className="size-5 accent-koba-red" />
            {m}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

async function CombatTab({ guildId, serverId, roles }: { guildId: string; serverId: string; roles: Role[] }) {
  const t = await prisma.travelSettings.findUnique({ where: { serverId } });
  return (
    <form action={saveCombatAction.bind(null, guildId, serverId)} className="space-y-4">
      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <Icon name="weapons" size={24} active={t?.combatOn ?? true} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">Combat Lock</h2>
        </div>
        <p className="text-sm text-soft">A PvP kill locks the killer and the victim for a short time, so nobody escapes or re-kits mid-fight. Only kills start a lock: the RCE console doesn&apos;t show damage.</p>
        <Toggle name="combatOn" label="Combat Lock is on" defaultChecked={t?.combatOn ?? true} />
        <Field label="Lock for (seconds)" hint="5 to 600.">
          <input name="combatSec" type="number" inputMode="numeric" min={5} max={600} defaultValue={t?.combatSec ?? 45} className="field" />
        </Field>
        <Toggle name="combatTeleports" label="Block teleports (home, teleport points, portals, team teleport and summon)" defaultChecked={t?.combatTeleports ?? true} />
        <Toggle name="combatRides" label="Block Dial-a-Ride vehicles" defaultChecked={t?.combatRides ?? true} />
        <Toggle name="combatKits" label="Block kit binds and claiming the bag" defaultChecked={t?.combatKits ?? true} />
      </section>
      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <Icon name="users" size={24} active={t?.teamTpOn || t?.teamSummonOn} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">Team teleport</h2>
        </div>
        <p className="text-sm text-soft">From the player panel (Team teleport): go to a clanmate, or summon one to you after they accept. Teammates are members of the same KOBA clan. Both have to be linked and online on this server.</p>
        <Toggle name="teamTpOn" label="Team teleport (go to a clanmate) is on" defaultChecked={t?.teamTpOn ?? false} />
        <Toggle name="teamSummonOn" label="Team summon (bring a clanmate to you) is on" defaultChecked={t?.teamSummonOn ?? false} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Who can use it">
            <RoleSelect name="teamRoleId" value={t?.teamRoleId} roles={roles} none="Everyone linked" />
          </Field>
          <Field label="Wait before teleporting (seconds)" hint="The moved player has to stand still. 0 to 60.">
            <input name="teamDelaySec" type="number" inputMode="numeric" min={0} max={60} defaultValue={t?.teamDelaySec ?? 5} className="field" />
          </Field>
          <Field label="Cooldown (minutes)">
            <input name="teamCooldownMin" type="number" inputMode="numeric" min={0} max={1440} defaultValue={t?.teamCooldownMin ?? 5} className="field" />
          </Field>
        </div>
      </section>
      <button className="btn-primary w-full sm:w-auto">Save</button>
    </form>
  );
}

async function HomeTab({ guildId, serverId, roles, monuments }: { guildId: string; serverId: string; roles: Role[]; monuments: string[] }) {
  const [t, homes] = await Promise.all([prisma.travelSettings.findUnique({ where: { serverId } }), prisma.playerHome.findMany({ where: { serverId }, orderBy: { setAt: "desc" }, take: 200 })]);
  return (
    <>
      <form action={saveHomeAction.bind(null, guildId, serverId)} className="card space-y-4">
        <div className="flex items-center gap-2">
          <Icon name="home" size={24} active={t?.homeEnabled} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">Home teleport</h2>
        </div>
        <p className="text-sm text-soft">The first time a player sends the emote, the spot they stand on becomes their home. After that, the same emote takes them home. Players can't move their home themselves; you can clear it below.</p>
        <Toggle name="homeEnabled" label="Home teleport is on" defaultChecked={t?.homeEnabled ?? false} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Emote">
            <EmoteSelect name="homeEmote" value={t?.homeEmote ?? "d11_quick_chat_orders_slot_4"} />
          </Field>
          <Field label="Chat it must be sent in">
            <ChatSelect name="homeChat" value={t?.homeChat} />
          </Field>
          <Field label="Wait before teleporting (seconds)" hint="Stops players escaping a fight. 0 to 120.">
            <input name="homeDelaySec" type="number" inputMode="numeric" min={0} max={120} defaultValue={t?.homeDelaySec ?? 10} className="field" />
          </Field>
          <Field label="Cooldown (minutes)">
            <input name="homeCooldownMin" type="number" inputMode="numeric" min={0} max={10080} defaultValue={t?.homeCooldownMin ?? 30} className="field" />
          </Field>
          <Field label="Who can use it">
            <RoleSelect name="homeRoleId" value={t?.homeRoleId} roles={roles} none="Everyone" />
          </Field>
        </div>
        <Toggle name="homeStandStill" label="Players must stand still during the wait" defaultChecked={t?.homeStandStill ?? true} />
        <Toggle name="homeNoMonuments" label="No homes inside monuments" defaultChecked={t?.homeNoMonuments ?? true} />
        <MonumentChecks name="homeBlockFrom" picked={t?.homeBlockFrom ?? []} monuments={monuments} legend="Can't teleport home from" />
        <Field label="Blocked players" hint="One gamertag per line. They can't use home, teleport points or binds on this server.">
          <textarea name="blacklist" rows={3} defaultValue={(t?.blacklist ?? []).join("\n")} className="field" />
        </Field>
        <button className="btn-primary w-full sm:w-auto">Save home</button>
      </form>
      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Saved homes · {homes.length}</h2>
        {homes.length === 0 ? <p className="text-sm text-muted">No player has saved a home yet.</p> : null}
        <ul className="space-y-2">
          {homes.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold">{h.gamertag}</span>
                <span className="block text-xs text-muted">
                  {Math.round(h.x)}, {Math.round(h.y)}, {Math.round(h.z)} · saved {h.setAt.toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "medium" })}
                </span>
              </span>
              <form action={deleteHomeAction.bind(null, guildId, serverId, h.id)}>
                <button className="btn-ghost min-h-10 text-sm text-koba-red">Clear</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

async function PointsTab({ guildId, serverId, roles, monuments, q, link }: { guildId: string; serverId: string; roles: Role[]; monuments: string[]; q: Search; link: (p: Record<string, string>) => string }) {
  const [points, currencies] = await Promise.all([
    prisma.teleportPoint.findMany({ where: { serverId }, orderBy: { name: "asc" } }),
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  const editing: TeleportPoint | "new" | null = q.edit === "new" ? "new" : (points.find((p) => p.id === q.edit) ?? null);
  if (editing) {
    const p = editing === "new" ? null : editing;
    const spots = pointPositions(p?.positions).map((v) => `${v.x}, ${v.y}, ${v.z}`);
    if (q.spot) spots.push(q.spot);
    return (
      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <Link href={link({ tab: "teleports" })} className="btn-ghost min-h-10" aria-label="Back">
            <Icon name="back" size={20} />
          </Link>
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">{p ? p.name : "New teleport point"}</h2>
        </div>
        <GrabSpot action={grabSpotAction.bind(null, guildId, serverId, { page: "travel", params: { tab: "teleports", edit: p?.id ?? "new" } })} />
        <form action={savePointAction.bind(null, guildId, serverId, p?.id ?? null)} className="space-y-4">
          <Toggle name="enabled" label="On" defaultChecked={p?.enabled ?? true} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint="Players see it, e.g. Arena or Outpost.">
              <input name="name" required maxLength={40} defaultValue={p?.name ?? ""} className="field" />
            </Field>
            <Field label="Emote">
              <EmoteSelect name="emote" value={p?.emote} />
            </Field>
            <Field label="Chat it must be sent in">
              <ChatSelect name="chat" value={p?.chat} />
            </Field>
            <Field label="Who can use it">
              <RoleSelect name="roleId" value={p?.roleId} roles={roles} none="Everyone" />
            </Field>
          </div>
          <Field label="Spots" hint="One per line as x, y, z. With more than one, KOBA picks one at random each time.">
            <textarea name="positions" rows={3} defaultValue={spots.join("\n")} className="field font-mono text-sm" placeholder="1203.5, 22.1, -540.8" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Wait before teleporting (seconds)" hint="Players must stand still while they wait.">
              <input name="delaySec" type="number" inputMode="numeric" min={0} max={120} defaultValue={p?.delaySec ?? 0} className="field" />
            </Field>
            <Field label="Kit on arrival" hint="The kit's name on your server. Empty = none.">
              <input name="kitName" maxLength={40} defaultValue={p?.kitName ?? ""} className="field" />
            </Field>
            <Field label="Cooldown per player (minutes)">
              <input name="playerCooldownMin" type="number" inputMode="numeric" min={0} max={10080} defaultValue={p?.playerCooldownMin ?? 10} className="field" />
            </Field>
            <Field label="Cooldown for everyone (minutes)" hint="After anyone uses it. 0 = off.">
              <input name="serverCooldownMin" type="number" inputMode="numeric" min={0} max={10080} defaultValue={p?.serverCooldownMin ?? 0} className="field" />
            </Field>
            <Field label="Price currency">
              <Select name="costCurrencyId" defaultValue={p?.costCurrencyId ?? ""} className="field">
                <option value="">Free</option>
                {currencies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Price">
              <input name="costAmount" type="number" inputMode="numeric" min={0} defaultValue={p?.costAmount ?? 0} className="field" />
            </Field>
          </div>
          <Toggle name="killFirst" label="Kill the player first (they respawn there; good for fresh kits)" defaultChecked={p?.killFirst ?? false} />
          <MonumentChecks name="blockFrom" picked={p?.blockFrom ?? []} monuments={monuments} legend="Can't teleport from" />
          <button className="btn-primary w-full sm:w-auto">Save teleport point</button>
        </form>
        {p ? (
          <form action={deletePointAction.bind(null, guildId, serverId, p.id)}>
            <ConfirmButton className="btn-ghost text-koba-red" message={`Delete ${p.name}?`}>
              Delete
            </ConfirmButton>
          </form>
        ) : null}
      </section>
    );
  }
  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Teleport points · {points.length}</h2>
        <Link href={link({ tab: "teleports", edit: "new" })} className="btn-primary min-h-10">
          <Icon name="plus" size={18} /> Add
        </Link>
      </div>
      {points.length === 0 ? <p className="text-sm text-muted">Places players travel to with an emote: an arena lobby, outpost, a VIP area.</p> : null}
      <ul className="space-y-2">
        {points.map((p) => (
          <li key={p.id}>
            <Link href={link({ tab: "teleports", edit: p.id })} className="flex items-center gap-3 rounded-2xl border border-line p-3 hover:bg-surface-2">
              <Icon name="map" size={22} active={p.enabled} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold">{p.name}</span>
                <span className="block text-xs text-muted">
                  {emoteLabel(p.emote)} · {pointPositions(p.positions).length} spot(s){p.costAmount ? ` · costs ${p.costAmount}` : ""}
                  {p.enabled ? "" : " · off"}
                </span>
              </span>
              <Icon name="next" size={20} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function BindsTab({ guildId, serverId, roles, monuments, q, link }: { guildId: string; serverId: string; roles: Role[]; monuments: string[]; q: Search; link: (p: Record<string, string>) => string }) {
  const binds = await prisma.emoteBind.findMany({ where: { serverId }, orderBy: [{ emote: "asc" }, { name: "asc" }] });
  const editing: EmoteBind | "new" | null = q.edit === "new" ? "new" : (binds.find((b) => b.id === q.edit) ?? null);
  const roleName = (id: string | null) => (id ? `@${roles.find((r) => r.id === id)?.name ?? "role"}` : "Everyone");
  if (editing) {
    const b = editing === "new" ? null : editing;
    const action = ACTIONS.find((a) => a.id === q.action)?.id ?? (b?.action as (typeof ACTIONS)[number]["id"] | undefined) ?? "kit";
    const overrides = action === "items" ? await prisma.customItem.findMany({ where: { guildId } }) : [];
    const known = SPAWNABLES.some((x) => x.id === b?.entity);
    return (
      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <Link href={link({ tab: "binds" })} className="btn-ghost min-h-10" aria-label="Back">
            <Icon name="back" size={20} />
          </Link>
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">{b ? b.name : "New emote bind"}</h2>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="What it does">
          {ACTIONS.map((a) => (
            <Link key={a.id} href={link({ tab: "binds", edit: b?.id ?? "new", action: a.id })} aria-current={a.id === action ? "page" : undefined} className={chip(a.id === action)}>
              {a.label}
            </Link>
          ))}
        </nav>
        <form action={saveBindAction.bind(null, guildId, serverId, b?.id ?? null)} className="space-y-4">
          <input type="hidden" name="action" value={action} />
          <Toggle name="enabled" label="On" defaultChecked={b?.enabled ?? true} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint="Players see it, e.g. Starter kit.">
              <input name="name" required maxLength={40} defaultValue={b?.name ?? ""} className="field" />
            </Field>
            <Field label="Emote">
              <EmoteSelect name="emote" value={b?.emote} />
            </Field>
            <Field label="Chat it must be sent in">
              <ChatSelect name="chat" value={b?.chat} />
            </Field>
            <Field label="Who gets this version" hint="Make one for everyone and one for a role on the same emote: players with the role get theirs.">
              <RoleSelect name="roleId" value={b?.roleId} roles={roles} none="Everyone" />
            </Field>
            <Field label="Combo: only after" hint="Pick a first Quick Chat (e.g. Out of ammo). This bind then only fires when the same player sends it, then this emote, inside the window. A bind without a combo on the same emote is the direct kit.">
              <Select name="primer" defaultValue={b?.primer ?? "none"} className="field">
                <option value="none">No combo (direct)</option>
                {EMOTES.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.group} · {e.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Combo window (seconds)" hint="3 to 60. Default 15.">
              <input name="comboSec" type="number" inputMode="numeric" min={3} max={60} defaultValue={b?.comboSec ?? 15} className="field w-40" />
            </Field>
          </div>
          {action === "kit" ? (
            <Field label="Kit name" hint="As it is on your server (kit list).">
              <input name="kitName" maxLength={40} defaultValue={b?.kitName ?? ""} className="field" />
            </Field>
          ) : null}
          {action === "items" ? <ItemPicker items={itemsForGuild(overrides)} initial={Array.isArray(b?.items) ? (b!.items as { shortname: string; quantity: number }[]) : []} /> : null}
          {action === "spawn" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Spawn">
                <Select name="entity" defaultValue={b?.entity ? (known ? b.entity : "custom") : SPAWNABLES[0]!.id} className="field">
                  {SPAWNABLES.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.group} · {x.label}
                    </option>
                  ))}
                  <option value="custom">Other (type its spawn name)</option>
                </Select>
              </Field>
              <Field label="Other spawn name" hint="Only for Other.">
                <input name="customEntity" maxLength={120} defaultValue={known ? "" : (b?.entity ?? "")} className="field" />
              </Field>
              <Field label="Offset up (metres)" hint="1 stops vehicles spawning in the ground.">
                <input name="offsetY" type="number" step="0.5" min={-50} max={50} defaultValue={b?.offsetY ?? 1} className="field" />
              </Field>
              <Field label="Offset forward / sideways (x, z)">
                <span className="flex gap-2">
                  <input name="offsetX" type="number" step="0.5" min={-50} max={50} defaultValue={b?.offsetX ?? 0} className="field" aria-label="Offset x" />
                  <input name="offsetZ" type="number" step="0.5" min={-50} max={50} defaultValue={b?.offsetZ ?? 0} className="field" aria-label="Offset z" />
                </span>
              </Field>
            </div>
          ) : null}
          {action === "command" ? (
            <Field label="Console commands" hint="One per line. {player} is the gamertag; {x} {y} {z} are where they stand.">
              <textarea name="commands" rows={4} defaultValue={(b?.commands ?? []).join("\n")} className="field font-mono text-sm" placeholder={'inventory.giveto "{player}" wood 1000'} />
            </Field>
          ) : null}
          <Field label="Cooldown per player (minutes)" hint="Up to 33 days (47,520).">
            <input name="cooldownMin" type="number" inputMode="numeric" min={0} max={47520} defaultValue={b?.cooldownMin ?? 60} className="field w-40" />
          </Field>
          <MonumentChecks name="blockIn" picked={b?.blockIn ?? []} monuments={monuments} legend="Doesn't work inside" />
          <button className="btn-primary w-full sm:w-auto">Save bind</button>
        </form>
        {b ? (
          <form action={deleteBindAction.bind(null, guildId, serverId, b.id)}>
            <ConfirmButton className="btn-ghost text-koba-red" message={`Delete ${b.name}?`}>
              Delete
            </ConfirmButton>
          </form>
        ) : null}
      </section>
    );
  }
  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Emote binds · {binds.length}</h2>
        <Link href={link({ tab: "binds", edit: "new" })} className="btn-primary min-h-10">
          <Icon name="plus" size={18} /> Add
        </Link>
      </div>
      {binds.length === 0 ? <p className="text-sm text-muted">Tie an emote to a kit, items, a vehicle or any console command. Give VIPs a better version of the same emote.</p> : null}
      <ul className="space-y-2">
        {binds.map((b) => (
          <li key={b.id}>
            <Link href={link({ tab: "binds", edit: b.id })} className="flex items-center gap-3 rounded-2xl border border-line p-3 hover:bg-surface-2">
              <Icon name={b.action === "kit" ? "kit" : b.action === "items" ? "items" : b.action === "spawn" ? "anchor" : "terminal"} size={22} active={b.enabled} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold">{b.name}</span>
                <span className="block text-xs text-muted">
                  {b.primer ? `${emoteLabel(b.primer)} + ` : ""}{emoteLabel(b.emote)} · {roleName(b.roleId)}
                  {b.enabled ? "" : " · off"}
                </span>
              </span>
              <Icon name="next" size={20} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function CooldownsTab({ guildId, serverId }: { guildId: string; serverId: string }) {
  const now = new Date();
  const [rows, points, binds, rides, portals] = await Promise.all([
    prisma.playerCooldown.findMany({ where: { serverId, until: { gt: now }, NOT: { system: { startsWith: "confirm:" } } }, orderBy: { until: "asc" }, take: 300 }),
    prisma.teleportPoint.findMany({ where: { serverId }, select: { id: true, name: true } }),
    prisma.emoteBind.findMany({ where: { serverId }, select: { id: true, name: true } }),
    prisma.rideVehicle.findMany({ where: { serverId }, select: { id: true, name: true } }),
    prisma.portal.findMany({ where: { serverId }, select: { id: true, name: true } }),
  ]);
  const names = new Map<string, string>([
    ...points.map((p) => [`tp:${p.id}`, p.name] as const),
    ...binds.map((b) => [`bind:${b.id}`, b.name] as const),
    ...rides.map((r) => [`ride:${r.id}`, r.name] as const),
    ...portals.map((p) => [`portal:${p.id}`, p.name] as const),
  ]);
  const label = (system: string) => (system === "home" ? "Home" : (names.get(system) ?? "Removed"));
  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Active cooldowns · {rows.length}</h2>
        {rows.length ? (
          <form action={resetCooldownAction.bind(null, guildId, serverId, {})}>
            <ConfirmButton className="btn-ghost min-h-10 text-sm" message="Clear every cooldown on this server?">
              Clear all
            </ConfirmButton>
          </form>
        ) : null}
      </div>
      {rows.length === 0 ? <p className="text-sm text-muted">Nobody is waiting on a cooldown.</p> : null}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
            <Icon name="clock" size={20} />
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-semibold">{r.key === "*" ? "Everyone" : r.gamertag}</span>
              <span className="block text-xs text-muted">
                {label(r.system)} · ready in {timeLeft(r.until.getTime() - now.getTime())}
              </span>
            </span>
            <form action={resetCooldownAction.bind(null, guildId, serverId, { id: r.id })}>
              <button className="btn-ghost min-h-10 text-sm">Reset</button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SpawnPicker({ value }: { value?: string | null }) {
  const known = SPAWNABLES.some((x) => x.id === value);
  return (
    <>
      <Field label="Vehicle">
        <Select name="entity" defaultValue={value ? (known ? value : "custom") : SPAWNABLES[0]!.id} className="field">
          {SPAWNABLES.filter((x) => x.group === "Vehicles" || x.group === "Animals").map((x) => (
            <option key={x.id} value={x.id}>
              {x.group} · {x.label}
            </option>
          ))}
          <option value="custom">Other (type its spawn name)</option>
        </Select>
      </Field>
      <Field label="Other spawn name" hint="Only for Other.">
        <input name="customEntity" maxLength={120} defaultValue={known ? "" : (value ?? "")} className="field" />
      </Field>
    </>
  );
}

async function RidesTab({ guildId, serverId, roles, monuments, q, link }: { guildId: string; serverId: string; roles: Role[]; monuments: string[]; q: Search; link: (p: Record<string, string>) => string }) {
  const rides = await prisma.rideVehicle.findMany({ where: { serverId }, orderBy: [{ emote: "asc" }, { name: "asc" }] });
  const editing: RideVehicle | "new" | null = q.edit === "new" ? "new" : (rides.find((r) => r.id === q.edit) ?? null);
  const roleName = (id: string | null) => (id ? `@${roles.find((r) => r.id === id)?.name ?? "role"}` : "Everyone");
  if (editing) {
    const r = editing === "new" ? null : editing;
    return (
      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <Link href={link({ tab: "rides" })} className="btn-ghost min-h-10" aria-label="Back">
            <Icon name="back" size={20} />
          </Link>
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">{r ? r.name : "New ride"}</h2>
        </div>
        <form action={saveRideAction.bind(null, guildId, serverId, r?.id ?? null)} className="space-y-4">
          <Toggle name="enabled" label="On" defaultChecked={r?.enabled ?? true} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint="Players see it, e.g. Minicopter.">
              <input name="name" required maxLength={40} defaultValue={r?.name ?? ""} className="field" />
            </Field>
            <Field label="Emote">
              <EmoteSelect name="emote" value={r?.emote} />
            </Field>
            <Field label="Chat it must be sent in">
              <ChatSelect name="chat" value={r?.chat} />
            </Field>
            <Field label="Who gets this version" hint="Same emote, one for everyone and one for a role: VIPs get theirs (a faster cooldown or a bigger vehicle).">
              <RoleSelect name="roleId" value={r?.roleId} roles={roles} none="Everyone" />
            </Field>
            <SpawnPicker value={r?.entity} />
            <Field label="Spawn ahead of the player (metres)" hint="Keeps the vehicle from landing on them.">
              <input name="ahead" type="number" step="0.5" min={-20} max={20} defaultValue={r?.ahead ?? 4} className="field" />
            </Field>
            <Field label="Spawn up (metres)">
              <input name="up" type="number" step="0.5" min={0} max={20} defaultValue={r?.up ?? 1} className="field" />
            </Field>
            <Field label="Low grade fuel to give" hint="0 = none.">
              <input name="fuel" type="number" inputMode="numeric" min={0} max={500} defaultValue={r?.fuel ?? 0} className="field" />
            </Field>
            <Field label="Cooldown per player (minutes)">
              <input name="cooldownMin" type="number" inputMode="numeric" min={0} max={10080} defaultValue={r?.cooldownMin ?? 30} className="field" />
            </Field>
          </div>
          <MonumentChecks name="blockIn" picked={r?.blockIn ?? []} monuments={monuments} legend="Can't call it inside" />
          <button className="btn-primary w-full sm:w-auto">Save ride</button>
        </form>
        {r ? (
          <form action={deleteRideAction.bind(null, guildId, serverId, r.id)}>
            <ConfirmButton className="btn-ghost text-koba-red" message={`Delete ${r.name}?`}>
              Delete
            </ConfirmButton>
          </form>
        ) : null}
      </section>
    );
  }
  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Dial-a-Ride · {rides.length}</h2>
        <Link href={link({ tab: "rides", edit: "new" })} className="btn-primary min-h-10">
          <Icon name="plus" size={18} /> Add
        </Link>
      </div>
      <p className="text-sm text-soft">A player sends the emote, then sends it again within 10 seconds to confirm, and the vehicle spawns next to them.</p>
      <ul className="space-y-2">
        {rides.map((r) => (
          <li key={r.id}>
            <Link href={link({ tab: "rides", edit: r.id })} className="flex items-center gap-3 rounded-2xl border border-line p-3 hover:bg-surface-2">
              <Icon name="anchor" size={22} active={r.enabled} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold">{r.name}</span>
                <span className="block text-xs text-muted">
                  {emoteLabel(r.emote)} · {roleName(r.roleId)} · every {r.cooldownMin} min
                  {r.enabled ? "" : " · off"}
                </span>
              </span>
              <Icon name="next" size={20} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const fmt = (x: number, y: number, z: number) => `${x}, ${y}, ${z}`;

async function PortalsTab({ guildId, serverId, roles, q, link }: { guildId: string; serverId: string; roles: Role[]; q: Search; link: (p: Record<string, string>) => string }) {
  const portals = await prisma.portal.findMany({ where: { serverId }, orderBy: { name: "asc" } });
  const editing: Portal | "new" | null = q.edit === "new" ? "new" : (portals.find((p) => p.id === q.edit) ?? null);
  if (editing) {
    const p = editing === "new" ? null : editing;
    const entry = q.entry ?? (p ? fmt(p.entryX, p.entryY, p.entryZ) : "");
    const exit = q.exit ?? (p && !p.kitOnly ? fmt(p.exitX, p.exitY, p.exitZ) : "");
    const back = (field: "entry" | "exit") => ({ page: "travel" as const, field, params: { tab: "portals", edit: p?.id ?? "new", ...(entry ? { entry } : {}), ...(exit ? { exit } : {}) } });
    return (
      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <Link href={link({ tab: "portals" })} className="btn-ghost min-h-10" aria-label="Back">
            <Icon name="back" size={20} />
          </Link>
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">{p ? p.name : "New portal"}</h2>
        </div>
        <p className="text-sm text-soft">Stand on the spot in game, type your gamertag and press Grab. Do the entry, then the exit.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <GrabSpot action={grabSpotAction.bind(null, guildId, serverId, back("entry"))} label="Grab entry" />
          <GrabSpot action={grabSpotAction.bind(null, guildId, serverId, back("exit"))} label="Grab exit" />
        </div>
        <form action={savePortalAction.bind(null, guildId, serverId, p?.id ?? null)} className="space-y-4">
          <Toggle name="enabled" label="On" defaultChecked={p?.enabled ?? true} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint="Players see it, e.g. Arena portal.">
              <input name="name" required maxLength={40} defaultValue={p?.name ?? ""} className="field" />
            </Field>
            <Field label="Who can use it">
              <RoleSelect name="roleId" value={p?.roleId} roles={roles} none="Everyone" />
            </Field>
            <Field label="Entry (x, y, z)">
              <input name="entry" defaultValue={entry} className="field font-mono text-sm" placeholder="1203.5, 22.1, -540.8" />
            </Field>
            <Field label="Exit (x, y, z)" hint="Not needed for a kit-only portal.">
              <input name="exit" defaultValue={exit} className="field font-mono text-sm" placeholder="-310, 40, 822" />
            </Field>
            <Field label="Size (metres from the spot)" hint="2 to 50.">
              <input name="radius" type="number" step="0.5" min={2} max={50} defaultValue={p?.radius ?? 6} className="field" />
            </Field>
            <Field label="Cooldown per player (minutes)">
              <input name="cooldownMin" type="number" inputMode="numeric" min={0} max={10080} defaultValue={p?.cooldownMin ?? 5} className="field" />
            </Field>
            <Field label="Kit" hint="The kit's name on your server. Empty = none.">
              <input name="kitName" maxLength={60} defaultValue={p?.kitName ?? ""} className="field" />
            </Field>
          </div>
          <Toggle name="twoWay" label="Two-way (the exit leads back)" defaultChecked={p?.twoWay ?? false} />
          <Toggle name="kitOnly" label="Kit only (walk in to get the kit, no teleport)" defaultChecked={p?.kitOnly ?? false} />
          <Toggle name="killFirst" label="Kill the player first (they arrive with a fresh kit)" defaultChecked={p?.killFirst ?? false} />
          <button className="btn-primary w-full sm:w-auto">Save portal</button>
        </form>
        {p ? (
          <form action={deletePortalAction.bind(null, guildId, serverId, p.id)}>
            <ConfirmButton className="btn-ghost text-koba-red" message={`Delete ${p.name}?`}>
              Delete
            </ConfirmButton>
          </form>
        ) : null}
      </section>
    );
  }
  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Portals · {portals.length}</h2>
        <Link href={link({ tab: "portals", edit: "new" })} className="btn-primary min-h-10">
          <Icon name="plus" size={18} /> Add
        </Link>
      </div>
      <p className="text-sm text-soft">Players walk into the entry and land at the exit, no emote needed. KOBA checks where players are every 5 seconds.</p>
      <ul className="space-y-2">
        {portals.map((p) => (
          <li key={p.id}>
            <Link href={link({ tab: "portals", edit: p.id })} className="flex items-center gap-3 rounded-2xl border border-line p-3 hover:bg-surface-2">
              <Icon name="map" size={22} active={p.enabled} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold">{p.name}</span>
                <span className="block text-xs text-muted">
                  {p.kitOnly ? `Kit only · ${p.kitName}` : p.twoWay ? "Two-way" : "One-way"} · {p.radius} m{p.enabled ? "" : " · off"}
                </span>
              </span>
              <Icon name="next" size={20} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
