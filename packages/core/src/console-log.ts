import { prisma } from "./db";

/** The longest console line kept; longer ones (big player lists) are cut. */
const MAX_TEXT = 4000;
const KEEP_MS = 24 * 3600_000;

type Row = { serverId: string; type: string; text: string };
const buffer: Row[] = [];
let timer: NodeJS.Timeout | null = null;

/** Queues a console line; lines are written in batches about once a second. */
export function recordConsoleLine(serverId: string, type: string | undefined, text: string) {
  // Postgres text can't hold NUL bytes (0x00), and RCE console output sometimes
  // has them; one such line used to make the whole batch fail to save.
  const clean = stripControl(text).trimEnd();
  if (!clean) return;
  buffer.push({ serverId, type: stripControl(type || "Generic").slice(0, 20) || "Generic", text: clean.slice(0, MAX_TEXT) });
  if (buffer.length > 5000) buffer.splice(0, buffer.length - 5000);
  timer ??= setTimeout(() => void flushConsoleLines(), 1000);
}

/** Removes NUL, carriage returns and other control characters, keeping tabs and newlines. */
export function stripControl(text: string) {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");
}

export async function flushConsoleLines() {
  timer = null;
  const rows = buffer.splice(0, buffer.length);
  if (rows.length) await prisma.consoleLine.createMany({ data: rows }).catch((err) => console.warn("console log:", err.message ?? err));
}

/** Deletes lines older than 24 hours. */
export const pruneConsoleLines = () => prisma.consoleLine.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_MS) } } });

/** Lines after `afterId` (or the latest `take` when there's none), oldest first. */
export async function consoleLinesAfter(serverId: string, afterId = 0, take = 300) {
  if (afterId > 0) return prisma.consoleLine.findMany({ where: { serverId, id: { gt: afterId } }, orderBy: { id: "asc" }, take });
  const rows = await prisma.consoleLine.findMany({ where: { serverId }, orderBy: { id: "desc" }, take });
  return rows.reverse();
}
