import { eventsTick, prisma } from "@kobabot/core";
import { consoleDeps } from "./travel";

/**
 * KOBA events (core/src/events.ts): every 5 seconds, each server with an event running or on a schedule
 * gets a tick (scheduled starts, joining → running, zones, time running out). Kills and emotes reach the
 * engine from the killfeed and the emote listener.
 */
const TICK_MS = 5000;
let busy = false;

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const [running, scheduled] = await Promise.all([
      prisma.eventRun.findMany({ where: { status: { in: ["joining", "running"] } }, distinct: ["serverId"], select: { serverId: true } }),
      prisma.gameEvent.findMany({ where: { enabled: true, NOT: { times: { isEmpty: true } }, server: { enabled: true } }, distinct: ["serverId"], select: { serverId: true } }),
    ]);
    const ids = [...new Set([...running, ...scheduled].map((r) => r.serverId))];
    await Promise.all(ids.map((serverId) => eventsTick(serverId, consoleDeps(serverId)).catch((err) => console.error(`events ${serverId}:`, err))));
  } finally {
    busy = false;
  }
}

export function startEvents() {
  setInterval(() => void tick(), TICK_MS).unref();
}
