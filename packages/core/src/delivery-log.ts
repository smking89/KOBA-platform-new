import { prisma } from "./db";

/**
 * Delivery log (ASTRObot parity): every item or kit give KOBAbot sends over RCON. A row is written as
 * "sending" before the command, then marked from the console reply:
 * - confirmed: a known success reply.
 * - failed: a known error reply (player offline, kit missing...).
 * - unconfirmed: no reply or one we don't know. Never treated as success, never re-sent by itself
 *   (a second give would double the items if the first arrived). Staff check in game, then Resend or Dismiss.
 * - error: the console couldn't be reached.
 * Reply shapes are the ones captured on a Rust Console server (in koba's ASTRObot).
 */

export const DELIVERY_STATUSES = ["sending", "confirmed", "failed", "unconfirmed", "error", "dismissed"] as const;
export const UNRESOLVED = ["sending", "unconfirmed", "error", "failed"];

const FAILED = [
  /^error\b/i,
  /^unknown command\b/i,
  /^(?:item|kit|player|entity|shortname|command)\s+not found\b/i,
  /^could not (?:find|give|spawn|give item)\b/i,
  /^couldn't find player\b/i,
  /^\[kitmanager\].*does not exist\b/i,
  /^invalid (?:arguments?|command|item|shortname|syntax)\b/i,
  /^no such\b/i,
  /^no player\b/i,
  /^permission denied\b/i,
  /^usage:/i,
];
const CONFIRMED = [/^command executed\.?$/i, /^(?:given|added|granted|gifted)\s+\d+/i, /^\d+\s*x?\s+\S+\s+(?:given|added|to\s)/i, /^success\b/i, /^\[kitmanager\].*(?:given|gave)\b/i];

export function classifyDeliveryReply(reply: string | null | undefined): "confirmed" | "failed" | "unconfirmed" {
  const text = String(reply ?? "").replaceAll("\u0000", "").trim();
  if (!text) return "unconfirmed";
  if (FAILED.some((p) => p.test(text))) return "failed";
  if (CONFIRMED.some((p) => p.test(text))) return "confirmed";
  return "unconfirmed";
}

/** inventory.giveto "Tag" rifle.ak 1 / kit givetoplayer "vip" "Tag" → what and to whom; null for other commands. */
export function parseGiveCommand(command: string): { kind: "item" | "kit"; gamertag: string } | null {
  const item = /^inventory\.giveto\s+"([^"]*)"\s+\S+\s+\d+/i.exec(command.trim());
  if (item) return { kind: "item", gamertag: item[1]! };
  const kit = /^kit\s+givetoplayer\s+"[^"]*"\s+"([^"]*)"/i.exec(command.trim());
  if (kit) return { kind: "kit", gamertag: kit[1]! };
  return null;
}

const guildOf = new Map<string, string>();
async function guildIdOf(serverId: string) {
  const hit = guildOf.get(serverId);
  if (hit) return hit;
  const s = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } });
  if (s) guildOf.set(serverId, s.guildId);
  return s?.guildId ?? null;
}

/**
 * Sends one command. When it is a give, the send is logged around it. A missing log row never blocks
 * the give itself. Returns the console reply, and throws like send does.
 */
export async function sendLogged(serverId: string, command: string, send: (cmd: string) => Promise<string>): Promise<string> {
  const give = parseGiveCommand(command);
  if (!give) return send(command);
  let id: string | null = null;
  try {
    const guildId = await guildIdOf(serverId);
    if (guildId) id = (await prisma.deliveryLog.create({ data: { guildId, serverId, gamertag: give.gamertag.slice(0, 64), kind: give.kind, command: command.slice(0, 500) }, select: { id: true } })).id;
  } catch (err) {
    console.warn("delivery log:", err instanceof Error ? err.message : err);
  }
  try {
    const reply = await send(command);
    if (id) await prisma.deliveryLog.update({ where: { id }, data: { status: classifyDeliveryReply(reply), reply: reply.slice(0, 300) } }).catch(() => null);
    return reply;
  } catch (err) {
    if (id) await prisma.deliveryLog.update({ where: { id }, data: { status: "error", reply: (err instanceof Error ? err.message : String(err)).slice(0, 300) } }).catch(() => null);
    throw err;
  }
}

/** Rows still "sending" after 10 minutes: the bot stopped mid-send. Shown as unconfirmed. */
export async function settleStaleDeliveries(now = new Date()) {
  return (await prisma.deliveryLog.updateMany({ where: { status: "sending", createdAt: { lt: new Date(now.getTime() - 10 * 60_000) } }, data: { status: "unconfirmed", reply: "No reply (the bot stopped while sending)." } })).count;
}

/** Log rows and players' sessions older than 90 days. */
export async function pruneDeliveryAndSessions(now = new Date()) {
  const before = new Date(now.getTime() - 90 * 86_400_000);
  await prisma.deliveryLog.deleteMany({ where: { createdAt: { lt: before } } });
  await prisma.playerSession.deleteMany({ where: { startedAt: { lt: before } } });
}
