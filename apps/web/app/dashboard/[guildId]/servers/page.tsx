import Link from "next/link";
import { prisma } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { TestServerButton } from "@/components/TestServerButton";
import { addServer, deleteServer, testServer } from "../actions";
import { setServerRanked } from "../setup-actions";

export const metadata = { title: "Game servers" };

export default async function Servers({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const servers = await prisma.gameServer.findMany({
    where: { guildId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, host: true, rconPort: true, ranked: true, listed: true, mapSha: true, mapWidth: true, mapHeight: true },
  });
  return (
    <>
      <PageHeader title="Game servers" subtitle="Your Rust Console Edition servers. Find the RCON details in your G-Portal or Nitrado panel." />
      <div className="space-y-3">
        {servers.length === 0 ? <Empty>No servers yet. Add one below.</Empty> : null}
        {servers.map((s) => (
          <div key={s.id} className="card overflow-hidden">
            <Link href={`/dashboard/${guildId}/servers/${s.id}`} className="-mx-4 -mt-4 mb-4 block md:-mx-5 md:-mt-5">
              {s.mapSha ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/maps/server/${s.id}?v=${s.mapSha.slice(0, 12)}`} alt={`${s.name} map`} width={s.mapWidth ?? 800} height={s.mapHeight ?? 800} loading="lazy" className="block aspect-[16/7] w-full object-cover" />
              ) : (
                <span className="flex aspect-[16/7] w-full flex-col items-center justify-center gap-1 bg-[#0d1433]/70 text-sm text-soft">
                  <Icon name="picture" size={28} />
                  Add your map
                </span>
              )}
            </Link>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-display text-[19px] font-bold title-shadow">{s.name}</p>
                <p className="text-sm text-muted">
                  {s.host}:{s.rconPort}
                </p>
              </div>
              <Link href={`/dashboard/${guildId}/servers/${s.id}`} className="btn-ghost min-h-10 text-sm">
                Map and heatmap
              </Link>
            </div>
            <form action={setServerRanked.bind(null, guildId, s.id)} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
              <div className="grid gap-2">
                <Toggle name="ranked" label="Ranked: kills count toward KOBA Score" defaultChecked={s.ranked} />
                <Toggle name="listed" label="Show a server card in the KOBA app (name, map, players online, last wipe)" defaultChecked={s.listed} />
              </div>
              <button className="btn-ghost min-h-11 text-sm">Save</button>
            </form>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <TestServerButton action={testServer.bind(null, guildId, s.id)} />
              <Link href={`/dashboard/${guildId}/servers/${s.id}/console`} className="btn-ghost flex-1 text-sm">
                <Icon name="terminal" size={18} /> Live console
              </Link>
              <form action={deleteServer.bind(null, guildId, s.id)} className="flex-1">
                <ConfirmButton message={`Remove ${s.name}?`} className="btn-ghost w-full text-sm text-koba-red">
                  Remove
                </ConfirmButton>
              </form>
            </div>
          </div>
        ))}
        <form action={addServer.bind(null, guildId)} className="card grid gap-4 sm:grid-cols-2">
          <h2 className="flex items-center gap-2 font-semibold sm:col-span-2"><Icon name="plus" size={20} /> Add a server</h2>
          <Field label="Name">
            <input name="name" required maxLength={60} placeholder="Main 2x" className="field" />
          </Field>
          <Field label="Server IP" hint="No port here.">
            <input name="host" required placeholder="123.45.67.89" className="field" />
          </Field>
          <Field label="RCON port">
            <input name="rconPort" required type="number" inputMode="numeric" placeholder="28016" className="field" />
          </Field>
          <Field label="RCON password" hint="Stored encrypted. Never shown again.">
            <input name="password" required type="password" autoComplete="off" className="field" />
          </Field>
          <button className="btn-primary sm:col-span-2">Add server</button>
        </form>
      </div>
    </>
  );
}
