import Link from "next/link";
import { gridRef, parseWindows, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { RaidWindows } from "@/components/RaidWindows";
import { removeOrpAction, saveOrpAction, saveZorpAction } from "../zone-actions";

export const metadata = { title: "ZORP and ORP" };

const STATE: Record<string, string> = { none: "Not set up yet", off: "Off", protected: "On: bases protected", open: "Raid window: raiding open" };

export default async function Zones({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ server?: string; saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" }, include: { zorp: true, orp: true } });
  if (!servers.length) {
    return (
      <>
        <PageHeader title="ZORP and ORP" subtitle="Raid protection for your servers." />
        <Empty>Add a game server first, under Servers.</Empty>
      </>
    );
  }
  const s = servers.find((x) => x.id === q.server) ?? servers[0]!;
  const zones = await prisma.orpZone.findMany({ where: { serverId: s.id, state: { not: "removed" } }, orderBy: { createdAt: "asc" } });
  const o = s.orp;
  const z = s.zorp;
  const flags = (prefix: "p" | "u") =>
    (
      [
        ["Pvp", "PvP damage"],
        ["Npc", "NPC damage"],
        ["BuildingDamage", "Building damage"],
        ["Building", "Building allowed"],
        ["Radiation", "Radiation (stops people leaving the team to raid)"],
      ] as const
    ).map(([k, label]) => <Toggle key={k} name={`${prefix}${k}`} label={label} defaultChecked={o ? Boolean(o[`${prefix}${k}` as keyof typeof o]) : prefix === "u" ? k !== "Radiation" : k === "Building"} />);

  return (
    <>
      <PageHeader title="ZORP and ORP" subtitle="ZORP protects every base on the server. ORP lets each player protect their own base while their team is offline." />
      {servers.length > 1 ? (
        <nav className="mb-3 flex flex-wrap gap-2" aria-label="Server">
          {servers.map((x) => (
            <Link key={x.id} href={`?server=${x.id}`} aria-current={x.id === s.id ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${x.id === s.id ? "border-white ring-1 ring-white font-bold text-white" : "border-line"}`}>
              {x.name}
            </Link>
          ))}
        </nav>
      ) : null}
      {q.saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> Saved. The server is updated within 30 seconds.
        </p>
      ) : null}
      {q.error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
        </p>
      ) : null}

      <form action={saveZorpAction.bind(null, guildId, s.id)} className="card space-y-4">
        <div className="flex items-center gap-2">
          <Icon name="shield" size={24} active={z?.enabled} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">ZORP · whole server</h2>
          <span className="text-xs text-muted">{STATE[z?.state ?? "none"]}</span>
        </div>
        <p className="text-sm text-soft">Turns building damage off across the whole map, so no base can be raided. Add raid windows to open raiding at set times each week.</p>
        <Toggle name="enabled" label="ZORP is on" defaultChecked={z?.enabled ?? false} />
        <RaidWindows initial={parseWindows(z?.windows ?? [])} timeZone={z?.timeZone ?? "UTC"} />
        <p className="text-xs text-muted">
          Messages for ZORP on, off and raid windows are under <Link href={`/dashboard/${guildId}/messages/zorp`} className="underline">Messages</Link>.
        </p>
        <button className="btn-primary w-full sm:w-auto">Save ZORP</button>
      </form>

      <form action={saveOrpAction.bind(null, guildId, s.id)} className="card mt-4 space-y-4">
        <div className="flex items-center gap-2">
          <Icon name="shield" size={24} active={o?.enabled} />
          <h2 className="flex-1 font-display text-lg font-bold title-shadow">ORP · each player</h2>
        </div>
        <p className="text-sm text-soft">Players switch it on from the Discord panel (Base protection) or their player page, pick their base on the map and add teammates. When all of them are offline, the rules on the left apply.</p>
        <Toggle name="enabled" label="Players can use ORP" defaultChecked={o?.enabled ?? false} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Zone size (meters from the middle)" hint="10 to 150.">
            <input name="size" type="number" inputMode="numeric" min={10} max={150} defaultValue={o?.size ?? 40} className="field" />
          </Field>
          <Field label="Players per ORP" hint="Owner plus teammates, 1 to 12.">
            <input name="maxMembers" type="number" inputMode="numeric" min={1} max={12} defaultValue={o?.maxMembers ?? 4} className="field" />
          </Field>
          <Field label="ORP zones per team">
            <input name="maxPerTeam" type="number" inputMode="numeric" min={1} max={5} defaultValue={o?.maxPerTeam ?? 1} className="field" />
          </Field>
          <Field label="Starts after (minutes)" hint="Stops players switching it on during a raid.">
            <input name="delayMinutes" type="number" inputMode="numeric" min={0} max={1440} defaultValue={o?.delayMinutes ?? 10} className="field" />
          </Field>
          <Field label="Protected after offline for (minutes)">
            <input name="offlineMinutes" type="number" inputMode="numeric" min={0} max={240} defaultValue={o?.offlineMinutes ?? 15} className="field" />
          </Field>
          <Field label="Level needed" hint="KOBA level. 0 = anyone linked.">
            <input name="requiredLevel" type="number" inputMode="numeric" min={0} max={500} defaultValue={o?.requiredLevel ?? 0} className="field" />
          </Field>
        </div>
        <Toggle name="playersCanDelete" label="Players can remove their own ORP" defaultChecked={o?.playersCanDelete ?? true} />
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="space-y-2 rounded-2xl border border-koba-green/50 p-3">
            <legend className="px-1 font-semibold text-koba-green">Protected · all offline</legend>
            {flags("p")}
            <Field label="Zone colour">
              <input name="pColor" type="color" defaultValue={rgbHex(o?.pColor ?? "0,255,0")} className="h-11 w-16 cursor-pointer rounded-xl border border-line bg-transparent" />
            </Field>
          </fieldset>
          <fieldset className="space-y-2 rounded-2xl border border-koba-red p-3">
            <legend className="px-1 font-semibold text-koba-red">Unprotected · someone online</legend>
            {flags("u")}
            <Field label="Zone colour">
              <input name="uColor" type="color" defaultValue={rgbHex(o?.uColor ?? "255,0,0")} className="h-11 w-16 cursor-pointer rounded-xl border border-line bg-transparent" />
            </Field>
          </fieldset>
        </div>
        <p className="text-xs text-muted">
          Saving applies to every ORP on this server. Protected and unprotected messages are under <Link href={`/dashboard/${guildId}/messages/orp`} className="underline">Messages</Link>.
        </p>
        <button className="btn-primary w-full sm:w-auto">Save ORP</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Active ORPs · {zones.length}</h2>
        {zones.length === 0 ? <p className="text-sm text-muted">No player has switched ORP on yet.</p> : null}
        <ul className="space-y-2">
          {zones.map((zn) => (
            <li key={zn.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-[#0d1433] p-3">
              <Icon name="shield" size={20} active={zn.state === "protected"} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-semibold">
                  {zn.ownerTag} · {gridRef(zn.x, zn.z, s.mapWorldSize)}
                </span>
                <span className="block text-xs text-muted">
                  {zn.state === "protected" ? "Protected" : zn.state === "pending" ? "Starting" : "Unprotected"} · {zn.members.join(", ")}
                </span>
              </span>
              <form action={removeOrpAction.bind(null, guildId, s.id, zn.id)}>
                <button className="btn-ghost min-h-10 text-sm text-koba-red">Remove</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function rgbHex(c: string) {
  const parts = c.split(",").map((n) => Math.min(255, Math.max(0, Number.parseInt(n, 10) || 0)));
  return `#${parts.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}
