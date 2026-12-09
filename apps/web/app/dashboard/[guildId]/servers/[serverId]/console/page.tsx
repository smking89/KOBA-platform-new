import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { PageHeader } from "@/components/Form";
import { LiveConsole } from "@/components/LiveConsole";
import { ServerTabs } from "@/components/ServerTabs";
import { runConsoleCommand } from "./actions";

export const metadata = { title: "Live console" };

/** The game server's live console, for testing and troubleshooting. */
export default async function ConsolePage({ params }: { params: Promise<{ guildId: string; serverId: string }> }) {
  const { guildId, serverId } = await params;
  await requireGuild(guildId);
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId }, select: { id: true, name: true } });
  if (!server) notFound();
  return (
    <div>
      <ServerTabs guildId={guildId} serverId={server.id} on="console" />
      <PageHeader title={`${server.name} console`} subtitle={`Live console of ${server.name}. Lines from the last 24 hours, newest at the bottom.`} action={<Link href={`/dashboard/${guildId}/servers`} className="btn-ghost px-4">Back to servers</Link>} />
      <LiveConsole serverId={server.id} run={runConsoleCommand.bind(null, guildId, server.id)} />
    </div>
  );
}
