import { pruneControlRuns, queueDueReapplies, serverControlsTick } from "@kobabot/core";
import { sendCommand } from "./rcon/manager";

/**
 * Server controls (core/src/server-controls.ts): the dashboard queues command batches (Apply, quick actions,
 * Reset); this sends them every 3 seconds and keeps the console's answers. Saved controls are re-applied after
 * a wipe or on the owner's timer, checked every minute.
 */
const deps = { send: (serverId: string, cmd: string) => sendCommand(serverId, cmd), sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) };

export function startServerControls() {
  let sending = false;
  setInterval(() => {
    if (sending) return;
    sending = true;
    serverControlsTick(deps)
      .then((n) => n && console.log(`[controls] sent ${n} batch${n === 1 ? "" : "es"}`))
      .catch((err) => console.error("server controls:", err))
      .finally(() => (sending = false));
  }, 3_000).unref();

  setInterval(() => {
    void queueDueReapplies()
      .then((ids) => ids.length && console.log(`[controls] re-applying on ${ids.length} server(s)`))
      .catch((err) => console.error("server controls re-apply:", err));
  }, 60_000).unref();

  setInterval(() => void pruneControlRuns().catch(() => undefined), 6 * 3600_000).unref();
}
