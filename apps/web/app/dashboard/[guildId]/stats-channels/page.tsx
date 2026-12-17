import { prisma } from "@kobabot/core";
import { getTextChannels, getVoiceChannels } from "@/lib/discord";
import { requireGuild } from "@/lib/session";
import { Field, PageHeader } from "@/components/Form";
import { Select } from "@/components/Select";
import { deleteStatChannelAction, saveStatChannelAction } from "../channel-tools-actions";

export const metadata = { title: "Stats channels" };

export default async function StatsChannels({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [rows, voice, text, servers] = await Promise.all([
    prisma.statChannel.findMany({ where: { guildId }, orderBy: { createdAt: "asc" } }),
    getVoiceChannels(guildId),
    getTextChannels(guildId),
    prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const channels = [...voice, ...text];
  const nameOf = (id: string) => channels.find((c) => c.id === id)?.name ?? "deleted channel";
  return (
    <>
      <PageHeader title="Stats channels" subtitle="A channel name that shows live numbers, like Online: 42/100. Numbers come from each server's health check every 5 minutes." />
      {q.error ? <p className="card mb-3 border-koba-red text-sm">{q.error}</p> : null}
      {q.saved ? <p className="card mb-3 text-sm">{q.saved === "deleted" ? "Removed." : "Saved. The name updates within a few minutes."}</p> : null}
      <p className="mb-3 text-sm text-soft">
        Tip: make a voice channel, turn off Connect for @everyone, and pick it here. Discord lets a channel be renamed twice every 10 minutes, so names update about every 6 minutes.
      </p>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="card flex flex-wrap items-center gap-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{r.lastName ?? r.template}</span>
              <span className="block text-xs text-muted">
                #{nameOf(r.channelId)} · {r.serverId ? (servers.find((s) => s.id === r.serverId)?.name ?? "deleted server") : "all servers"}
              </span>
            </span>
            <form action={deleteStatChannelAction.bind(null, guildId, r.id)}>
              <button className="btn-ghost min-h-10 text-sm">Remove</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={saveStatChannelAction.bind(null, guildId)} className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Add a stats channel</h2>
        <Field label="Channel">
          <Select name="channelId" defaultValue="" className="field">
            <option value="">Pick a channel</option>
            {channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.type === 2 ? "" : "#"}
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Numbers from">
          <Select name="serverId" defaultValue="" className="field">
            <option value="">All servers added up</option>
            {servers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Name" hint="Placeholders: {online} {max} {queued} {server} {status}">
          <input name="template" required maxLength={100} defaultValue="Online: {online}/{max}" className="field" />
        </Field>
        <button className="btn-primary w-full sm:w-auto">Save</button>
      </form>
    </>
  );
}
