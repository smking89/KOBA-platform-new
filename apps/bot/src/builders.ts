import { builderTick, dueSpawnGroups, groupCommands, prisma, queueNodeRespawns } from "@kobabot/core";
import { sendCommand } from "./rcon/manager";

/**
 * Node builds (pyramids, signs...) and spawn groups from the dashboard's World builders page.
 * Builds go out a batch every 2 seconds per server; groups are checked every 30 seconds.
 */
export function startBuilders() {
  let building = false;
  setInterval(() => {
    if (building) return;
    building = true;
    void (async () => {
      const rows = await prisma.nodeBuild.findMany({ where: { status: { in: ["queued", "spawning"] }, server: { enabled: true } }, select: { serverId: true }, distinct: ["serverId"] });
      await Promise.all(rows.map((r) => builderTick(r.serverId, (cmd) => sendCommand(r.serverId, cmd)).catch((err) => console.warn(`builder ${r.serverId}:`, err?.message ?? err))));
    })()
      .catch((err) => console.error("builders:", err))
      .finally(() => (building = false));
  }, 2_000).unref();

  setInterval(() => void queueNodeRespawns().catch((err) => console.error("node respawns:", err)), 300_000).unref();

  let grouping = false;
  setInterval(() => {
    if (grouping) return;
    grouping = true;
    void (async () => {
      for (const g of await dueSpawnGroups()) {
        for (const cmd of groupCommands(g)) await sendCommand(g.serverId, cmd).catch((err) => console.warn(`spawn group ${g.name}:`, err?.message ?? err));
      }
    })()
      .catch((err) => console.error("spawn groups:", err))
      .finally(() => (grouping = false));
  }, 30_000).unref();
}
