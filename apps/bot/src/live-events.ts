import { announceDueEvents, announceDueWipes, endNativeEvent, entityPosition, foundEntity, OILRIG_FREQUENCIES, parseBroadcasters, parseEventLine, prisma, purgeOldEvents, recordNativeEvent, refreshMonuments, serversNeedingMonuments, type NativeEventType } from "@kobabot/core";
import { onConsoleLine, sendCommand, sendCommandCollect } from "./rcon/manager";

/**
 * Live events on server maps:
 * - "[EVENT" console lines (cargo, heli, Chinook, airdrops, seasonal) as they arrive;
 * - oil rig crates from the radio broadcasters, and Bradley and heli wreckage, checked every minute;
 * - monuments from `world.monuments` when missing or a day old;
 * - owners' custom events announced when they start.
 */
export function startLiveEvents() {
  onConsoleLine((serverId, msg) => {
    const type = parseEventLine(msg.Message ?? "");
    if (type) void recordNativeEvent(serverId, type).catch((err) => console.error("event:", err));
  });

  const rigs = new Map<string, Set<NativeEventType>>();
  let polling = false;
  setInterval(() => {
    if (polling) return;
    polling = true;
    void (async () => {
      const servers = await prisma.gameServer.findMany({ where: { enabled: true }, select: { id: true } });
      for (const { id } of servers) {
        try {
          // Oil rigs: a frequency appears while the crate is hacked and goes when it's done.
          const now = new Set<NativeEventType>();
          for (const b of parseBroadcasters(await sendCommand(id, "rf.listboardcaster"))) {
            const type = OILRIG_FREQUENCIES[b.frequency];
            if (!type) continue;
            now.add(type);
            await recordNativeEvent(id, type, { x: b.x, z: b.z });
          }
          for (const type of rigs.get(id) ?? []) if (!now.has(type)) await endNativeEvent(id, type);
          rigs.set(id, now);
          // Wreckage means Bradley or the patrol heli was just destroyed.
          for (const [entity, type] of [["servergibs_bradley", "bradley_down"], ["servergibs_patrolhelicopter", "heli_down"]] as const) {
            const out = await sendCommand(id, `find_entity ${entity}`);
            if (foundEntity(out, entity)) await recordNativeEvent(id, type, entityPosition(out));
          }
        } catch (err) {
          console.warn(`live events ${id}:`, (err as Error).message ?? err);
        }
      }
    })()
      .catch((err) => console.error("live events:", err))
      .finally(() => (polling = false));
  }, 60_000).unref();

  // Monuments: refresh servers that have none or whose list is a day old (a wipe can change the map).
  const monuments = () =>
    void serversNeedingMonuments()
      .then(async (servers) => {
        for (const s of servers) await refreshMonuments(s.id, (cmd) => sendCommandCollect(s.id, cmd)).catch((err) => console.warn(`monuments ${s.id}:`, err.message ?? err));
      })
      .catch((err) => console.error("monuments:", err));
  setTimeout(monuments, 30_000).unref();
  setInterval(monuments, 15 * 60_000).unref();

  setInterval(() => void announceDueEvents().catch((err) => console.error("event announce:", err)), 30_000).unref();
  // Wipe posts: once a new wipe's seed and monuments are in (or after 30 minutes).
  setInterval(() => void announceDueWipes().catch((err) => console.error("wipe announce:", err)), 60_000).unref();
  setInterval(() => void purgeOldEvents().catch((err) => console.error("event purge:", err)), 86_400_000).unref();
}
