import { prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Icon } from "@/components/Icon";
import { JobList } from "@/components/JobList";
import { restoreBackup } from "../setup-actions";

export const metadata = { title: "Backup and restore" };

export default async function Backup({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ error?: string; started?: string }> }) {
  const { guildId } = await params;
  const { error, started } = await searchParams;
  await requireGuild(guildId);
  const jobs = await prisma.guildJob.findMany({ where: { guildId, type: "RESTORE" }, orderBy: { createdAt: "desc" }, take: 5 });
  return (
    <>
      <PageHeader title="Backup" subtitle="One file with your server layout and all KOBAbot settings. Restore it here or on a new server." />
      {error ? <p className="card mb-3 border-koba-red text-sm">{error}</p> : null}
      {started ? (
        <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm">
          <Icon name="check" size={18} className="text-koba-red" /> Restore started. KOBAbot is working on it.
        </p>
      ) : null}
      <JobList jobs={jobs} />

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="flex items-center gap-2 font-bold">
            <Icon name="download" size={20} className="text-koba-red" /> Download a backup
          </h2>
          <ul className="space-y-1 text-sm text-neutral-300">
            <li>Server name, roles with colours, categories, channels and permissions</li>
            <li>Game servers (without RCON passwords)</li>
            <li>Currencies, shops, categories, items, prices and in-game items</li>
            <li>Staff roles, link role and your item list changes</li>
          </ul>
          <p className="text-xs text-muted">Player balances and purchase history stay in KOBAbot and aren't in the file.</p>
          <a href={`/dashboard/${guildId}/backup/download`} className="btn-primary w-full">
            <Icon name="download" size={20} /> Download backup
          </a>
        </section>

        <form action={restoreBackup.bind(null, guildId)} className="card space-y-3">
          <h2 className="flex items-center gap-2 font-bold">
            <Icon name="upload" size={20} className="text-koba-red" /> Restore from a file
          </h2>
          <Field label="Backup file (.json)">
            <input name="file" type="file" accept="application/json,.json" required className="field file:mr-3 file:rounded-md file:border-0 file:bg-koba-red file:px-3 file:py-1.5 file:text-white" />
          </Field>
          <Toggle name="layout" label="Roles, channels and permissions" defaultChecked />
          <Toggle name="config" label="KOBAbot settings, currencies and shops" defaultChecked />
          <Toggle name="serverName" label="Server name" />
          <p className="text-xs text-muted">Restoring adds and updates by name. It never deletes roles, channels, shops or balances. Re-enter RCON passwords afterwards.</p>
          <ConfirmButton message="Restore this backup to this server?" className="btn-primary w-full">
            Restore
          </ConfirmButton>
        </form>
      </div>
    </>
  );
}
