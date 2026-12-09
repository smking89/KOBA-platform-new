import Link from "next/link";
import { NODE_KINDS, SHAPES, SHAPE_LABELS, SPAWNABLES, buildShape, groupEntries, prisma, shapeOptions, spotsOf, type ShapeId, type Vec3 } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { ConfirmButton } from "@/components/ConfirmButton";
import { GrabSpot } from "@/components/GrabSpot";
import { Notice } from "../staff/ui";
import { grabSpotAction } from "../travel-actions";
import { addEntryAction, buildControlAction, createBuildAction, groupControlAction, removeEntryAction, respawnAction, saveGroupAction } from "../builders-actions";

export const metadata = { title: "World builders" };

type Search = Record<string, string | undefined>;
const SAVED: Record<string, string> = {
  build: "Building now. Nodes appear a few every couple of seconds.",
  rebuild: "Spawning it again now.",
  stop: "Stopped.",
  delete: "Deleted.",
  deleted: "Deleted.",
  respawn: "Respawn timer saved.",
  group: "Group saved.",
  entry: "Added to the group.",
  spawning: "Spawning the group within 30 seconds.",
};
const chip = (on: boolean) => `inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${on ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`;
const spotText = (v: Vec3) => `${Math.round(v.x * 10) / 10}, ${Math.round(v.y * 10) / 10}, ${Math.round(v.z * 10) / 10}`;

function parseSpot(v?: string): Vec3 | null {
  const n = String(v ?? "").replace(/[()]/g, "").split(/[\s,]+/).filter(Boolean).map(Number);
  return n.length === 3 && n.every(Number.isFinite) ? { x: n[0]!, y: n[1]!, z: n[2]! } : null;
}

export default async function Builders({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<Search> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const header = <PageHeader title="World builders" subtitle="Pyramids, bridges, houses, arenas and signs made of nodes, plus groups of crates, vehicles and more that respawn on a timer." />;
  if (!servers.length)
    return (
      <>
        {header}
        <Empty>Add a game server first, under Servers.</Empty>
      </>
    );
  const s = servers.find((x) => x.id === q.server) ?? servers[0]!;
  const tab = q.tab === "groups" ? "groups" : "nodes";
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
        <Link href={link({ tab: "nodes" })} aria-current={tab === "nodes" ? "page" : undefined} className={chip(tab === "nodes")}>
          Node builds
        </Link>
        <Link href={link({ tab: "groups" })} aria-current={tab === "groups" ? "page" : undefined} className={chip(tab === "groups")}>
          Spawn groups
        </Link>
      </nav>
      <Notice saved={q.saved} error={q.error} map={SAVED} />
      {tab === "nodes" ? <NodesTab guildId={guildId} serverId={s.id} q={q} link={link} /> : <GroupsTab guildId={guildId} serverId={s.id} q={q} link={link} />}
    </>
  );
}

/** A small drawing of the shape: from above, or from the front for signs. */
function Preview({ spots, front }: { spots: Vec3[]; front: boolean }) {
  if (!spots.length) return null;
  const pts = spots.map((p) => ({ a: p.x, b: front ? -p.y : p.z }));
  const [minA, maxA] = [Math.min(...pts.map((p) => p.a)), Math.max(...pts.map((p) => p.a))];
  const [minB, maxB] = [Math.min(...pts.map((p) => p.b)), Math.max(...pts.map((p) => p.b))];
  const span = Math.max(maxA - minA, maxB - minB, 1);
  const pad = span * 0.06 + 1;
  const r = Math.max(0.5, span / 90);
  return (
    <svg viewBox={`${minA - pad} ${minB - pad} ${maxA - minA + 2 * pad} ${maxB - minB + 2 * pad}`} className="max-h-64 w-full rounded-2xl border border-line bg-[#0d1433]" role="img" aria-label="Preview">
      {pts.map((p, i) => (
        <circle key={i} cx={p.a} cy={p.b} r={r * 1.6} fill="#cbd5e1" fillOpacity={0.85} />
      ))}
    </svg>
  );
}

async function NodesTab({ guildId, serverId, q, link }: { guildId: string; serverId: string; q: Search; link: (p: Record<string, string>) => string }) {
  const builds = await prisma.nodeBuild.findMany({ where: { serverId }, orderBy: { createdAt: "desc" } });
  const shape: ShapeId = SHAPES.find((x) => x === q.shape) ?? "pyramid";
  const kinds = q.kinds ? q.kinds.split(",") : ["stone"];
  const origin = parseSpot(q.spot);
  const to = parseSpot(q.to);
  // Preview from the current form values (the Preview button sends them in the address).
  let preview: Vec3[] = [];
  let previewError = "";
  try {
    preview = buildShape(origin ?? { x: 0, y: 0, z: 0 }, shapeOptions({ ...q, shape, to: to ?? (shape === "bridge" && origin ? null : { x: 20, y: 0, z: 0 }) }));
  } catch (e) {
    previewError = e instanceof Error ? e.message : "";
  }
  const keep = Object.fromEntries(Object.entries(q).filter((e): e is [string, string] => !!e[1] && !["saved", "error", "server"].includes(e[0])));
  const num = (name: string, label: string, def: number, min: number, max: number, hint?: string, step = 1) => (
    <Field label={label} hint={hint}>
      <input name={name} type="number" inputMode="decimal" step={step} min={min} max={max} defaultValue={q[name] ?? def} className="field" />
    </Field>
  );
  return (
    <>
      <section className="card space-y-4">
        <h2 className="font-display text-lg font-bold title-shadow">Build with nodes</h2>
        <nav className="flex flex-wrap gap-2" aria-label="Shape">
          {SHAPES.map((x) => (
            <Link key={x} href={link({ ...keep, tab: "nodes", shape: x })} aria-current={x === shape ? "page" : undefined} className={chip(x === shape)}>
              {SHAPE_LABELS[x].label}
            </Link>
          ))}
        </nav>
        <p className="text-sm text-soft">{SHAPE_LABELS[shape].hint}</p>
        <GrabSpot action={grabSpotAction.bind(null, guildId, serverId, { page: "builders", field: "spot", params: { ...keep, tab: "nodes" } })} label="Where to build: grab a player's spot" />
        {shape === "bridge" ? <GrabSpot action={grabSpotAction.bind(null, guildId, serverId, { page: "builders", field: "to", params: { ...keep, tab: "nodes" } })} label="The bridge's far end: grab a player's spot" /> : null}
        <form method="get" className="space-y-4">
          <input type="hidden" name="server" value={serverId} />
          <input type="hidden" name="tab" value="nodes" />
          <input type="hidden" name="shape" value={shape} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint="Optional.">
              <input name="name" maxLength={40} defaultValue={q.name ?? ""} className="field" />
            </Field>
            <Field label="Spot (x, y, z)" hint={shape === "sign" ? "The middle of the sign's bottom edge." : "The middle of the build."}>
              <input name="spot" defaultValue={origin ? spotText(origin) : ""} placeholder="1203.5, 22.1, -540.8" className="field font-mono text-sm" />
            </Field>
            {shape === "bridge" ? (
              <Field label="Far end (x, y, z)">
                <input name="to" defaultValue={to ? spotText(to) : ""} className="field font-mono text-sm" />
              </Field>
            ) : null}
          </div>
          <fieldset className="flex flex-wrap gap-4 rounded-2xl border border-line p-3">
            <legend className="px-1 text-sm font-semibold">Node types (mixed at random)</legend>
            {NODE_KINDS.map((k) => (
              <label key={k.id} className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" name="kinds" value={k.id} defaultChecked={kinds.includes(k.id)} className="size-5 accent-koba-red" />
                {k.label}
              </label>
            ))}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-3">
            {shape === "sign" ? (
              <Field label="Text" hint="Two lines at most, 16 letters each. Put | between lines.">
                <input name="text" maxLength={40} defaultValue={q.text ?? "KOBA"} className="field" />
              </Field>
            ) : null}
            {shape === "pyramid" || shape === "spiral" ? num("size", "Layers", 5, 1, shape === "spiral" ? 16 : 12) : null}
            {shape === "house" ? (
              <>
                {num("width", "Width (nodes)", 7, 3, 15)}
                {num("depth", "Depth (nodes)", 6, 3, 15)}
                {num("size", "Floors", 2, 1, 3)}
              </>
            ) : null}
            {shape === "arena" ? (
              <>
                {num("radius", "Radius (metres)", 30, 10, 80)}
                {num("size", "Wall rows", 3, 1, 5)}
              </>
            ) : null}
            {shape === "scatter" ? (
              <>
                {num("count", "How many", 30, 1, 300)}
                {num("radius", "Within (metres)", 60, 5, 500)}
              </>
            ) : null}
            {num("gap", "Gap between nodes (metres)", 2.5, 1, 10, "Nodes are about 2 m wide.", 0.5)}
            {shape !== "bridge" && shape !== "scatter" ? num("rotation", "Turn (degrees)", 0, 0, 359) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {num("respawnHours", "Respawn every (hours)", 0, 0, 48, "0 = spawn once.")}
            {num("respawnPercent", "Respawn share (%)", 100, 1, 100, "Under 100 respawns a random part each time.")}
          </div>
          <div>
            <p className="mb-2 text-sm text-muted">{previewError ? previewError : `${preview.length} nodes`}</p>
            <Preview spots={preview} front={shape === "sign"} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost">
              <Icon name="eye" size={18} /> Preview
            </button>
            <button formAction={createBuildAction.bind(null, guildId, serverId)} className="btn-primary">
              <Icon name="construction" size={18} /> Build on the server
            </button>
          </div>
        </form>
      </section>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Saved builds · {builds.length}</h2>
        {builds.length === 0 ? <p className="text-sm text-muted">Nothing built yet.</p> : null}
        <ul className="space-y-3">
          {builds.map((b) => {
            const total = spotsOf(b.runSpots ?? b.spots).length;
            const busy = b.status === "queued" || b.status === "spawning";
            return (
              <li key={b.id} className="space-y-2 rounded-2xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Icon name="construction" size={22} active={busy} />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block font-semibold">{b.name}</span>
                    <span className="block text-xs text-muted">
                      {SHAPE_LABELS[b.shape as ShapeId]?.label ?? b.shape} · {spotsOf(b.spots).length} nodes · {b.kinds.join(", ")} ·{" "}
                      {busy ? `spawning ${b.progress}/${total}` : b.status === "stopped" ? "stopped" : b.lastSpawnAt ? `spawned ${b.lastSpawnAt.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC` : "waiting"}
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <form action={respawnAction.bind(null, guildId, serverId, b.id)} className="flex flex-wrap items-end gap-2">
                    <Field label="Respawn (hours)">
                      <input name="respawnHours" type="number" min={0} max={48} defaultValue={b.respawnHours} className="field w-24" />
                    </Field>
                    <Field label="Share (%)">
                      <input name="respawnPercent" type="number" min={1} max={100} defaultValue={b.respawnPercent} className="field w-24" />
                    </Field>
                    <button className="btn-ghost min-h-11 text-sm">Save</button>
                  </form>
                  {busy ? (
                    <form action={buildControlAction.bind(null, guildId, serverId, b.id, "stop")}>
                      <button className="btn-ghost min-h-11 text-sm">
                        <Icon name="pause" size={16} /> Stop
                      </button>
                    </form>
                  ) : (
                    <form action={buildControlAction.bind(null, guildId, serverId, b.id, "rebuild")}>
                      <button className="btn-ghost min-h-11 text-sm">
                        <Icon name="reset" size={16} /> Spawn again
                      </button>
                    </form>
                  )}
                  <form action={buildControlAction.bind(null, guildId, serverId, b.id, "delete")}>
                    <ConfirmButton className="btn-ghost min-h-11 text-sm text-koba-red" message={`Forget ${b.name}? Nodes already on the map stay until the next wipe.`}>
                      Delete
                    </ConfirmButton>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted">Deleting a build only forgets it: nodes already on the map stay until they're mined or the map wipes.</p>
      </section>
    </>
  );
}

async function GroupsTab({ guildId, serverId, q, link }: { guildId: string; serverId: string; q: Search; link: (p: Record<string, string>) => string }) {
  const groups = await prisma.spawnGroup.findMany({ where: { serverId }, orderBy: { name: "asc" } });
  const g = q.edit === "new" ? "new" : (groups.find((x) => x.id === q.edit) ?? null);
  if (g) {
    const group = g === "new" ? null : g;
    const entries = groupEntries(group?.entries);
    const label = (id: string) => SPAWNABLES.find((x) => x.id === id)?.label ?? id;
    const spot = parseSpot(q.spot);
    return (
      <section className="card space-y-4">
        <div className="flex items-center gap-2">
          <Link href={link({ tab: "groups" })} className="btn-ghost min-h-10" aria-label="Back">
            <Icon name="back" size={20} />
          </Link>
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">{group ? group.name : "New spawn group"}</h2>
          {group ? (
            <form action={groupControlAction.bind(null, guildId, serverId, group.id, "spawn")}>
              <button className="btn-primary min-h-10" disabled={!entries.length}>
                <Icon name="play" size={18} /> Spawn now
              </button>
            </form>
          ) : null}
        </div>
        <form action={saveGroupAction.bind(null, guildId, serverId, group?.id ?? null)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint="e.g. Event loot or Vehicle spawns.">
              <input name="name" required maxLength={40} defaultValue={group?.name ?? ""} className="field" />
            </Field>
            <Field label="Every (minutes)" hint="5 minutes to 7 days.">
              <input name="intervalMin" type="number" min={5} max={10080} defaultValue={group?.intervalMin ?? 60} className="field" />
            </Field>
          </div>
          <Toggle name="scheduled" label="Respawn on the timer" defaultChecked={group?.scheduled ?? false} />
          <Field label="Say in game when it spawns" hint="Optional. Colour tags work.">
            <input name="broadcast" maxLength={200} defaultValue={group?.broadcast ?? ""} className="field" />
          </Field>
          <button className="btn-primary w-full sm:w-auto">Save group</button>
        </form>
        {group ? (
          <>
            <h3 className="font-semibold">In this group · {entries.length}</h3>
            <ul className="space-y-2">
              {entries.map((e, i) => (
                <li key={i} className="flex items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{label(e.entity)}</span>
                    <span className="block font-mono text-xs text-muted">{spotText(e)}</span>
                  </span>
                  <form action={removeEntryAction.bind(null, guildId, serverId, group.id, i)}>
                    <button className="btn-ghost min-h-10 text-sm text-koba-red">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
            <GrabSpot action={grabSpotAction.bind(null, guildId, serverId, { page: "builders", params: { tab: "groups", edit: group.id } })} />
            <form action={addEntryAction.bind(null, guildId, serverId, group.id)} className="grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-2">
              <Field label="Add">
                <Select name="entity" defaultValue="crate_elite" className="field">
                  {SPAWNABLES.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.group} · {x.label}
                    </option>
                  ))}
                  <option value="custom">Other (type its spawn name)</option>
                </Select>
              </Field>
              <Field label="Other spawn name" hint="Only for Other.">
                <input name="customEntity" maxLength={120} className="field" />
              </Field>
              <Field label="Spot (x, y, z)">
                <input name="spot" defaultValue={spot ? spotText(spot) : ""} className="field font-mono text-sm" />
              </Field>
              <div className="flex items-end">
                <button className="btn-primary w-full">
                  <Icon name="plus" size={18} /> Add to group
                </button>
              </div>
            </form>
            <form action={groupControlAction.bind(null, guildId, serverId, group.id, "delete")}>
              <ConfirmButton className="btn-ghost text-koba-red" message={`Delete ${group.name}?`}>
                Delete group
              </ConfirmButton>
            </form>
          </>
        ) : null}
      </section>
    );
  }
  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Spawn groups · {groups.length}</h2>
        <Link href={link({ tab: "groups", edit: "new" })} className="btn-primary min-h-10">
          <Icon name="plus" size={18} /> Add
        </Link>
      </div>
      {groups.length === 0 ? <p className="text-sm text-muted">Group crates, vehicles, SAM sites or animals at fixed spots, then spawn them all at once or on a timer.</p> : null}
      <ul className="space-y-2">
        {groups.map((x) => (
          <li key={x.id}>
            <Link href={link({ tab: "groups", edit: x.id })} className="flex items-center gap-3 rounded-2xl border border-line p-3 hover:bg-surface-2">
              <Icon name="clock" size={22} active={x.scheduled} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold">{x.name}</span>
                <span className="block text-xs text-muted">
                  {groupEntries(x.entries).length} things · {x.scheduled ? `every ${x.intervalMin} min` : "timer off"}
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
