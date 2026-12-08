import { SENSOR_EVERY_MS, prisma, recordServerInfo } from "@kobabot/core";
import { sendCommand } from "./rcon/manager";

/** Server health: asks each enabled game server for `serverinfo` every 5 minutes and keeps the numbers. */
export function startServerSensor() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const servers = await prisma.gameServer.findMany({ where: { enabled: true }, select: { id: true, name: true } });
      for (const s of servers) {
        try {
          await recordServerInfo(s.id, await sendCommand(s.id, "serverinfo"));
        } catch (err) {
          console.warn(`server sensor: ${s.name}: ${(err as Error).message}`);
        }
      }
    } finally {
      running = false;
    }
  };
  setTimeout(() => void tick(), 20_000).unref();
  setInterval(() => void tick(), SENSOR_EVERY_MS).unref();
}
