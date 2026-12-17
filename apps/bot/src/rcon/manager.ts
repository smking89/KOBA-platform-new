import { decryptSecret, prisma, pruneConsoleLines, recordConsoleLine, sendLogged, settleStaleDeliveries, pruneDeliveryAndSessions } from "@kobabot/core";
import { WebRcon, type RconMessage } from "@kobabot/core";

/** Console lines each server pushes (kills, chat), passed to whoever listens (the killfeed). */
type LineListener = (serverId: string, msg: RconMessage) => void;
const lineListeners = new Set<LineListener>();
export function onConsoleLine(fn: LineListener) {
  lineListeners.add(fn);
}

/**
 * Every console line is also kept for 24 hours (the dashboard's live console) and printed to the bot's log as
 * "[console <server>] line", so `docker compose logs -f bot` shows the live console. CONSOLE_LOG=0 turns printing off.
 * The RCON password is never printed: only the server's name is.
 */
const printing = process.env.CONSOLE_LOG !== "0";
const names = new Map<string, string>();
onConsoleLine((serverId, msg) => {
  recordConsoleLine(serverId, msg.Type, msg.Message ?? "");
  if (printing) for (const line of String(msg.Message ?? "").split("\n")) if (line.trim()) console.log(`[console ${names.get(serverId) ?? serverId}] ${line}`);
});
setInterval(() => void pruneConsoleLines().catch(() => undefined), 3600_000).unref();
// Delivery log: gives stuck in "sending" become unconfirmed; log rows and sessions older than 90 days go.
setInterval(() => void settleStaleDeliveries().catch(() => undefined), 5 * 60_000).unref();
setInterval(() => void pruneDeliveryAndSessions().catch(() => undefined), 6 * 3600_000).unref();

/** One RCON connection per game server, opened on first use. */
const clients = new Map<string, { client: WebRcon; updatedAt: number }>();

export async function getRcon(serverId: string): Promise<WebRcon> {
  const server = await prisma.gameServer.findUniqueOrThrow({ where: { id: serverId } });
  if (!server.enabled) throw new Error(`Server ${server.name} is disabled`);
  names.set(serverId, server.name);
  const cached = clients.get(serverId);
  // Reconnect if the owner changed the address or password in the dashboard.
  if (cached && cached.updatedAt === server.updatedAt.getTime()) return cached.client;
  cached?.client.close();
  const client = new WebRcon({
    host: server.host,
    port: server.rconPort,
    password: decryptSecret(server.rconPasswordEnc),
    onMessage: (msg) => {
      for (const fn of lineListeners) fn(serverId, msg);
    },
    onOpen: () => console.log(`[console ${server.name}] RCON connected to ${server.host}:${server.rconPort}`),
  });
  clients.set(serverId, { client, updatedAt: server.updatedAt.getTime() });
  return client;
}

/** Sends one console command. Item and kit gives are written to the delivery log around the send. */
export async function sendCommand(serverId: string, command: string): Promise<string> {
  return sendLogged(serverId, command, async (cmd) => (await getRcon(serverId)).send(cmd));
}

/** A command whose output may also arrive as console log lines (see WebRcon.sendCollect). */
export async function sendCommandCollect(serverId: string, command: string): Promise<string> {
  return (await getRcon(serverId)).sendCollect(command);
}

export function closeAll() {
  for (const { client } of clients.values()) client.close();
  clients.clear();
}
