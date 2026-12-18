import type { Prisma, ServerControls } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { getItem } from "./items";
import {
  BAN_OPTIONS,
  BAN_PRESETS,
  CONTROL_SETTINGS,
  MODIFIER_TYPES,
  QUICK_ACTIONS,
  banCommand,
  clearModifierCommand,
  disablePresetCommand,
  enablePresetCommand,
  setModifierCommand,
  settingCommand,
  unbanCommand,
  type BanOption,
  type BanPreset,
  type ControlGroup,
  type ModifierType,
} from "./server-control-commands";
import { WIPE_STALE_MS } from "./wipes";

export * from "./server-control-commands";

/**
 * Server controls: the owner sets rates, time of day, world switches, per-item modifiers and item bans on the
 * dashboard, then presses Apply (or a quick action). The dashboard only queues a ServerControlRun; the bot
 * sends its commands (serverControlsTick) and keeps the console's answers so the owner sees what happened.
 */

export interface Modifier {
  item: string;
  type: ModifierType;
  value: number;
}
export interface ItemBan {
  item: string;
  options: BanOption[];
}
interface Applied {
  modifiers?: Modifier[];
  bans?: ItemBan[];
  banPresets?: BanPreset[];
}

export const MAX_MODIFIERS = 100;
export const MAX_BANS = 150;
/** Gap between two commands of one run, so the console isn't flooded. */
const COMMAND_GAP_MS = 250;
/** A run stuck in "sending" this long (bot restarted mid-run) is marked failed. */
const STALE_SENDING_MS = 10 * 60_000;
/** Runs kept per server for the history list. */
const KEEP_RUNS = 40;

/** Item shortnames as the console takes them: "rifle.ak", "explosive.timed". */
const ITEM = /^[a-z0-9][a-z0-9._-]{0,59}$/;
export const isItemName = (s: string) => ITEM.test(s);

const round = (n: number) => Math.round(n * 100) / 100;

// ─── Reading what's stored ──────────────────────────────────────────────────────────────────────────────

export function controlSettings(json: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const raw = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  for (const s of CONTROL_SETTINGS) {
    const v = raw[s.id];
    if (v === null || v === undefined || v === "") continue;
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    out[s.id] = s.kind === "toggle" ? (n ? 1 : 0) : round(Math.min(s.max, Math.max(s.min, n)));
  }
  return out;
}

export function controlModifiers(json: unknown): Modifier[] {
  const out: Modifier[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(json) ? (json as Record<string, unknown>[]) : []) {
    const item = String(raw?.item ?? "").trim().toLowerCase();
    const t = MODIFIER_TYPES.find((m) => m.id === raw?.type);
    const n = Number(raw?.value);
    if (!isItemName(item) || !t || !Number.isFinite(n) || n < 0) continue;
    const key = `${item}|${t.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ item, type: t.id, value: t.id === "workbenchlevel" ? Math.round(Math.min(3, n)) : round(Math.min(t.max, n)) });
  }
  return out.slice(0, MAX_MODIFIERS);
}

export function controlBans(json: unknown): ItemBan[] {
  const out = new Map<string, ItemBan>();
  for (const raw of Array.isArray(json) ? (json as Record<string, unknown>[]) : []) {
    const item = String(raw?.item ?? "").trim().toLowerCase();
    const opts = (Array.isArray(raw?.options) ? raw.options : [raw?.options]).map(String);
    let options = BAN_OPTIONS.map((o) => o.id).filter((o) => opts.includes(o)) as BanOption[];
    if (options.includes("All")) options = ["All"];
    if (!isItemName(item) || !options.length) continue;
    out.set(item, { item, options });
  }
  return [...out.values()].slice(0, MAX_BANS);
}

export const controlPresets = (v: unknown): BanPreset[] => BAN_PRESETS.map((p) => p.id).filter((p) => (Array.isArray(v) ? v : []).includes(p));

// ─── Commands ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * Everything Apply sends: settings, then modifiers and bans, undoing the modifiers, bans and tech tree locks
 * that were removed since the last apply.
 */
export function applyCommands(c: Pick<ServerControls, "settings" | "modifiers" | "bans" | "banPresets" | "applied">): string[] {
  const out: string[] = [];
  for (const [id, v] of Object.entries(controlSettings(c.settings))) out.push(settingCommand(id, v));

  const before = (c.applied && typeof c.applied === "object" ? c.applied : {}) as Applied;
  const mods = controlModifiers(c.modifiers);
  const modKeys = new Set(mods.map((m) => `${m.item}|${m.type}`));
  for (const m of controlModifiers(before.modifiers)) if (!modKeys.has(`${m.item}|${m.type}`)) out.push(clearModifierCommand(m.item, m.type));
  for (const m of mods) out.push(setModifierCommand(m.item, m.type, m.value));

  const bans = controlBans(c.bans);
  const banned = new Set(bans.map((b) => b.item));
  for (const b of controlBans(before.bans)) if (!banned.has(b.item)) out.push(unbanCommand(b.item));
  for (const b of bans) out.push(banCommand(b.item, b.options));

  const presets = controlPresets(c.banPresets);
  for (const p of controlPresets(before.banPresets)) if (!presets.includes(p)) out.push(disablePresetCommand(p));
  for (const p of presets) out.push(enablePresetCommand(p));
  return out;
}

/** Puts every setting back to the game's default and removes KOBA's modifiers, bans and tech tree locks. */
export function resetCommands(c: Pick<ServerControls, "settings" | "applied" | "modifiers" | "bans" | "banPresets">): string[] {
  const out: string[] = [];
  const set = controlSettings(c.settings);
  for (const s of CONTROL_SETTINGS) if (s.id in set) out.push(settingCommand(s.id, s.def));
  const before = (c.applied && typeof c.applied === "object" ? c.applied : {}) as Applied;
  const mods = new Map([...controlModifiers(before.modifiers), ...controlModifiers(c.modifiers)].map((m) => [`${m.item}|${m.type}`, m]));
  for (const m of mods.values()) out.push(clearModifierCommand(m.item, m.type));
  const items = new Set([...controlBans(before.bans), ...controlBans(c.bans)].map((b) => b.item));
  for (const item of items) out.push(unbanCommand(item));
  for (const p of new Set([...controlPresets(before.banPresets), ...controlPresets(c.banPresets)])) out.push(disablePresetCommand(p));
  return out;
}

/** The game never needs to see a server's IP address on our pages: replies have them masked. */
export function maskAddresses(text: string): string {
  return text
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g, "•.•.•.•")
    .replace(/\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\b/gi, "•:•:•");
}

// ─── Dashboard ──────────────────────────────────────────────────────────────────────────────────────────

export async function getServerControls(serverId: string) {
  return prisma.serverControls.findUnique({ where: { serverId } });
}

/** Saves one part of the page; parts left out are kept. Unknown item names are refused. */
export async function saveServerControls(
  serverId: string,
  input: { settings?: unknown; settingsGroups?: readonly ControlGroup[]; modifiers?: unknown; bans?: unknown; banPresets?: unknown; reapplyAfterWipe?: boolean; reapplyEveryHours?: unknown },
) {
  const data: Prisma.ServerControlsUncheckedUpdateInput = {};
  if (input.settings !== undefined) {
    let next = controlSettings(input.settings);
    // A page that shows only some groups keeps the values of the others.
    if (input.settingsGroups) {
      const mine = new Set(CONTROL_SETTINGS.filter((s) => input.settingsGroups!.includes(s.group)).map((s) => s.id));
      const old = controlSettings((await prisma.serverControls.findUnique({ where: { serverId }, select: { settings: true } }))?.settings);
      next = { ...Object.fromEntries(Object.entries(old).filter(([k]) => !mine.has(k))), ...Object.fromEntries(Object.entries(next).filter(([k]) => mine.has(k))) };
    }
    data.settings = next as Prisma.InputJsonValue;
  }
  if (input.modifiers !== undefined) {
    const mods = controlModifiers(input.modifiers);
    const bad = mods.find((m) => !getItem(m.item));
    if (bad) throw new UserError("bad_item", `"${bad.item}" isn't an item KOBA knows. Pick one from the list.`);
    data.modifiers = mods as unknown as Prisma.InputJsonValue;
  }
  if (input.bans !== undefined) {
    const bans = controlBans(input.bans);
    const bad = bans.find((b) => !getItem(b.item));
    if (bad) throw new UserError("bad_item", `"${bad.item}" isn't an item KOBA knows. Pick one from the list.`);
    data.bans = bans as unknown as Prisma.InputJsonValue;
  }
  if (input.banPresets !== undefined) data.banPresets = controlPresets(input.banPresets);
  if (input.reapplyAfterWipe !== undefined) data.reapplyAfterWipe = input.reapplyAfterWipe;
  if (input.reapplyEveryHours !== undefined) {
    const h = Math.round(Number(input.reapplyEveryHours));
    data.reapplyEveryHours = Number.isFinite(h) ? Math.min(168, Math.max(0, h)) : 0;
  }
  return prisma.serverControls.upsert({
    where: { serverId },
    create: { ...(data as Prisma.ServerControlsUncheckedCreateInput), serverId },
    update: data,
  });
}

/** Queues console commands for the bot to send, shown under Recent with their answers. */
export async function queueControlCommands(serverId: string, label: string, commands: string[], requestedBy?: string | null) {
  if (!commands.length) throw new UserError("nothing", "Nothing to send yet. Set a value first.");
  const busy = await prisma.serverControlRun.count({ where: { serverId, status: { in: ["queued", "sending"] } } });
  if (busy >= 5) throw new UserError("busy", "KOBA is still sending your last changes. Try again in a moment.");
  return prisma.serverControlRun.create({ data: { serverId, label, commands, requestedBy: requestedBy ?? null } });
}

/** Apply: queues every saved setting and remembers what was sent, so the next apply can undo removals. */
export async function applyServerControls(serverId: string, requestedBy?: string | null, label = "Apply", now = new Date()) {
  const c = await prisma.serverControls.findUnique({ where: { serverId } });
  if (!c) throw new UserError("nothing", "Nothing to send yet. Set a value first.");
  const run = await queueControlCommands(serverId, label, applyCommands(c), requestedBy);
  const applied: Applied = { modifiers: controlModifiers(c.modifiers), bans: controlBans(c.bans), banPresets: controlPresets(c.banPresets) };
  await prisma.serverControls.update({ where: { id: c.id }, data: { applied: applied as unknown as Prisma.InputJsonValue, lastAppliedAt: now } });
  return run;
}

/** Reset: game defaults for everything KOBA set, and clears the page. */
export async function resetServerControls(serverId: string, requestedBy?: string | null) {
  const c = await prisma.serverControls.findUnique({ where: { serverId } });
  if (!c) throw new UserError("nothing", "KOBA hasn't changed anything on this server.");
  const run = await queueControlCommands(serverId, "Reset to game defaults", resetCommands(c), requestedBy);
  await prisma.serverControls.update({ where: { id: c.id }, data: { settings: {}, modifiers: [], bans: [], banPresets: [], applied: {}, lastAppliedAt: new Date() } });
  return run;
}

export async function runQuickAction(serverId: string, actionId: string, requestedBy?: string | null) {
  const a = QUICK_ACTIONS.find((x) => x.id === actionId);
  if (!a) throw new UserError("bad_action", "That action isn't available.");
  return queueControlCommands(serverId, a.label, a.commands, requestedBy);
}

export async function recentControlRuns(serverId: string, take = 10) {
  return prisma.serverControlRun.findMany({ where: { serverId }, orderBy: { createdAt: "desc" }, take });
}

// ─── Bot ────────────────────────────────────────────────────────────────────────────────────────────────

export interface ControlDeps {
  send(serverId: string, command: string): Promise<string>;
  sleep(ms: number): Promise<void>;
  now?: () => Date;
}

/** Sends one queued run. Claims it first, so two bot ticks can't send it twice. */
export async function sendControlRun(id: string, deps: ControlDeps): Promise<boolean> {
  const now = deps.now?.() ?? new Date();
  const claim = await prisma.serverControlRun.updateMany({ where: { id, status: "queued" }, data: { status: "sending", startedAt: now } });
  if (!claim.count) return false;
  const run = await prisma.serverControlRun.findUniqueOrThrow({ where: { id } });
  const results: { command: string; reply: string; ok: boolean }[] = [];
  for (const [i, command] of run.commands.entries()) {
    if (i) await deps.sleep(COMMAND_GAP_MS);
    try {
      const reply = await deps.send(run.serverId, command);
      results.push({ command, reply: maskAddresses(String(reply ?? "")).slice(0, 600), ok: true });
    } catch (err) {
      results.push({ command, reply: maskAddresses(err instanceof Error ? err.message : String(err)).slice(0, 300), ok: false });
    }
  }
  const failed = results.length > 0 && results.every((r) => !r.ok);
  await prisma.serverControlRun.update({
    where: { id },
    data: { status: failed ? "failed" : "done", results: results as unknown as Prisma.InputJsonValue, finishedAt: deps.now?.() ?? new Date() },
  });
  return true;
}

/**
 * Re-applies saved controls that are due: a few minutes after a wipe KOBA saw, or every N hours.
 * Returns the server ids it queued.
 */
export async function queueDueReapplies(now = new Date()): Promise<string[]> {
  const list = await prisma.serverControls.findMany({
    where: { lastAppliedAt: { not: null }, server: { enabled: true }, OR: [{ reapplyAfterWipe: true }, { reapplyEveryHours: { gt: 0 } }] },
  });
  const queued: string[] = [];
  for (const c of list) {
    if (!applyCommands(c).length) continue;
    let label = "";
    if (c.reapplyAfterWipe) {
      const wipes = await prisma.serverWipe.findMany({ where: { serverId: c.serverId }, orderBy: { detectedAt: "desc" }, take: 2, select: { detectedAt: true } });
      const w = wipes[0];
      // The first save KOBA ever sees isn't a wipe; wait 5 minutes so the world is up.
      if (w && wipes.length > 1 && c.lastAppliedAt! < w.detectedAt && now.getTime() - w.detectedAt.getTime() >= 5 * 60_000 && now.getTime() - w.detectedAt.getTime() < WIPE_STALE_MS) label = "Re-apply after wipe";
    }
    if (!label && c.reapplyEveryHours > 0 && now.getTime() - c.lastAppliedAt!.getTime() >= c.reapplyEveryHours * 3600_000 - 30_000) label = `Re-apply every ${c.reapplyEveryHours} h`;
    if (!label) continue;
    try {
      await applyServerControls(c.serverId, null, label, now);
      queued.push(c.serverId);
    } catch {
      // Busy or empty: try again next tick.
    }
  }
  return queued;
}

/** The bot's loop: fails runs left half-sent by a restart, then sends queued runs, oldest first. */
export async function serverControlsTick(deps: ControlDeps): Promise<number> {
  const now = deps.now?.() ?? new Date();
  await prisma.serverControlRun.updateMany({
    where: { status: "sending", startedAt: { lt: new Date(now.getTime() - STALE_SENDING_MS) } },
    data: { status: "failed", finishedAt: now },
  });
  const queued = await prisma.serverControlRun.findMany({ where: { status: "queued", server: { enabled: true } }, orderBy: { createdAt: "asc" }, take: 20, select: { id: true } });
  let sent = 0;
  for (const r of queued) if (await sendControlRun(r.id, deps)) sent++;
  return sent;
}

/** Keeps the newest runs per server. */
export async function pruneControlRuns(): Promise<void> {
  const servers = await prisma.serverControlRun.groupBy({ by: ["serverId"], _count: true });
  for (const s of servers) {
    if (s._count <= KEEP_RUNS) continue;
    const keep = await prisma.serverControlRun.findMany({ where: { serverId: s.serverId }, orderBy: { createdAt: "desc" }, take: KEEP_RUNS, select: { id: true } });
    await prisma.serverControlRun.deleteMany({ where: { serverId: s.serverId, id: { notIn: keep.map((k) => k.id) }, status: { in: ["done", "failed"] } } });
  }
}
