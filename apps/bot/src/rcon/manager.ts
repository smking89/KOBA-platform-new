import { decryptSecret, prisma } from "@kobabot/core";
import { WebRcon, type RconMessage } from "@kobabot/core";

/** Console lines each server pushes (kills, chat), passed to whoever listens (the killfeed). */
type LineListener = (serverId: string, msg: RconMessage) => void;
const lineListeners = new Set<LineListener>();
export function onConsoleLine(fn: LineListener) {
  lineListeners.add(fn);
}

/** One RCON connection per game server, opened on first use. */
const clients = new Map<string, { client: WebRcon; updatedAt: number }>();

export async function getRcon(serverId: string): Promise<WebRcon> {
  const server = await prisma.gameServer.findUniqueOrThrow({ where: { id: serverId } });
  if (!server.enabled) throw new Error(`Server ${server.name} is disabled`);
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
  });
  clients.set(serverId, { client, updatedAt: server.updatedAt.getTime() });
  return client;
}

export async function sendCommand(serverId: string, command: string): Promise<string> {
  return (await getRcon(serverId)).send(command);
}

export function closeAll() {
  for (const { client } of clients.values()) client.close();
  clients.clear();
}
