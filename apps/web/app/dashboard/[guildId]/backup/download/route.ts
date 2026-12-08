import { captureLayout, exportBackup, kitImagesForBackup } from "@kobabot/core";
import { getGuildStructure } from "@/lib/discord";
import { requireGuild } from "@/lib/session";

export async function GET(_req: Request, { params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const { guild, session } = await requireGuild(guildId);
  const live = await getGuildStructure(guildId);
  const roles = new Map(live?.roles.map((r) => [r.id, r.name]) ?? []);
  const channels = new Map(live?.channels.map((c) => [c.id, c.name]) ?? []);
  const backup = await exportBackup(
    guildId,
    { roleName: (id) => roles.get(id) ?? null, channelName: (id) => channels.get(id) ?? null },
    live ? captureLayout(guildId, live.roles, live.channels) : null,
    // The marketplace kits this owner sells, with their pictures.
    await kitImagesForBackup(session.userId).catch(() => []),
  );
  const slug = guild.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "server";
  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="kobabot-backup-${slug}-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
