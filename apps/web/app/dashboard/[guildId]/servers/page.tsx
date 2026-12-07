import { prisma } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Empty, Field, PageHeader } from "@/components/Form";
import { TestServerButton } from "@/components/TestServerButton";
import { addServer, deleteServer, testServer } from "../actions";

export const metadata = { title: "Game servers" };

export default async function Servers({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const servers = await prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" } });
  return (
    <>
      <PageHeader title="Game servers" subtitle="Your Rust Console Edition servers. Find the RCON details in your G-Portal or Nitrado panel." />
      <div className="space-y-3">
        {servers.length === 0 ? <Empty>No servers yet. Add one below.</Empty> : null}
        {servers.map((s) => (
          <div key={s.id} className="card">
            <p className="font-semibold">{s.name}</p>
            <p className="text-sm text-muted">
              {s.host}:{s.rconPort}
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <TestServerButton action={testServer.bind(null, guildId, s.id)} />
              <form action={deleteServer.bind(null, guildId, s.id)} className="flex-1">
                <ConfirmButton message={`Remove ${s.name}?`} className="btn-ghost w-full text-sm text-koba-red">
                  Remove
                </ConfirmButton>
              </form>
            </div>
          </div>
        ))}
        <form action={addServer.bind(null, guildId)} className="card grid gap-4 sm:grid-cols-2">
          <h2 className="flex items-center gap-2 font-semibold text-koba-red sm:col-span-2"><Icon name="plus" size={20} /> Add a server</h2>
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
