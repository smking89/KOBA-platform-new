import { automationsTick, prisma } from "@kobabot/core";
import { consoleDeps } from "./travel";

/**
 * Automations (core/src/automations.ts): every 30 seconds, each server with an automation on a schedule,
 * an interval or a wipe trigger gets a check. Each due automation runs on its own, waits included.
 */
let busy = false;

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const servers = await prisma.automation.findMany({ where: { server: { enabled: true }, OR: [{ runRequested: true }, { enabled: true, trigger: { in: ["schedule", "interval", "wipe"] } }] }, distinct: ["serverId"], select: { serverId: true } });
    for (const { serverId } of servers) {
      const ran = await automationsTick(serverId, consoleDeps(serverId)).catch((err) => (console.error(`automations ${serverId}:`, err), [] as string[]));
      if (ran.length) console.log(`[automations] ${serverId}: started ${ran.length}`);
    }
  } finally {
    busy = false;
  }
}

export function startAutomations() {
  setInterval(() => void tick(), 30_000).unref();
}
