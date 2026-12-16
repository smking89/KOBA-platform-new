import type { Automation, Prisma, SkipNight } from "@prisma/client";
import { prisma } from "./db";
import { giveKitCommand } from "./delivery";
import { emoteLabel, isEmote, type QuickChat } from "./emotes";
import { UserError } from "./errors";
import { dueSlot } from "./events";
import { inGameSay } from "./ingame";
import { notify } from "./messages";
import { timeLeft } from "./travel";
import { WIPE_STALE_MS } from "./wipes";
import { isValidTimeZone } from "./zones";

/**
 * Automations: a list of steps KOBA runs on one server. Wipe-day scripts, random drops, weekend boosts and
 * restart warnings are all automations. The bot calls automationsTick() every 30 s; Skip Night votes come
 * from the emote listener (skipNightVote).
 */

export type AutomationStep =
  | { kind: "command"; text: string }
  | { kind: "wait"; seconds: number }
  | { kind: "say"; text: string }
  | { kind: "kitAll"; kit: string }
  | { kind: "kitRandom"; kit: string; count: number };

export const STEP_KINDS: { id: AutomationStep["kind"]; label: string }[] = [
  { id: "say", label: "Message in game" },
  { id: "command", label: "Console command" },
  { id: "wait", label: "Wait" },
  { id: "kitAll", label: "Kit for everyone online" },
  { id: "kitRandom", label: "Kit for random players" },
];

export const TRIGGERS = [
  { id: "schedule", label: "On a schedule" },
  { id: "interval", label: "Every few minutes" },
  { id: "wipe", label: "After a wipe" },
  { id: "manual", label: "Only by hand" },
] as const;
export type Trigger = (typeof TRIGGERS)[number]["id"];

export const MAX_STEPS = 40;
export const MAX_AUTOMATIONS = 50;
/** Longest an automation may take, waits included. */
export const MAX_TOTAL_WAIT_SEC = 3 * 3600;
/** A run that started longer ago than this is treated as crashed and may run again. */
const STALE_RUN_MS = MAX_TOTAL_WAIT_SEC * 1000 + 10 * 60_000;

export interface AutomationDeps {
  send(command: string): Promise<unknown>;
  sleep(ms: number): Promise<void>;
  now?: () => Date;
  pick?: (n: number) => number;
}

const KIT = /^[\w .:'-]{1,60}$/;

export function automationSteps(json: unknown): AutomationStep[] {
  const out: AutomationStep[] = [];
  for (const raw of Array.isArray(json) ? (json as Record<string, unknown>[]) : []) {
    const text = String(raw?.text ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 500);
    const kit = String(raw?.kit ?? "").trim().slice(0, 60);
    switch (raw?.kind) {
      case "command":
        if (text) out.push({ kind: "command", text });
        break;
      case "say":
        if (text) out.push({ kind: "say", text });
        break;
      case "wait": {
        const seconds = Math.round(Number(raw.seconds));
        if (Number.isFinite(seconds) && seconds > 0) out.push({ kind: "wait", seconds: Math.min(seconds, 3600) });
        break;
      }
      case "kitAll":
        if (KIT.test(kit)) out.push({ kind: "kitAll", kit });
        break;
      case "kitRandom":
        if (KIT.test(kit)) out.push({ kind: "kitRandom", kit, count: Math.max(1, Math.min(20, Math.round(Number(raw.count) || 1))) });
        break;
    }
  }
  return out.slice(0, MAX_STEPS);
}

/** "say Welcome · wait 30 s · kit starter for everyone" for lists. */
export function stepSummary(s: AutomationStep): string {
  switch (s.kind) {
    case "command":
      return s.text;
    case "say":
      return `Say: ${s.text}`;
    case "wait":
      return `Wait ${s.seconds >= 60 && s.seconds % 60 === 0 ? `${s.seconds / 60} min` : `${s.seconds} s`}`;
    case "kitAll":
      return `${s.kit} kit for everyone online`;
    case "kitRandom":
      return `${s.kit} kit for ${s.count} random player${s.count === 1 ? "" : "s"}`;
  }
}

// ─── Running ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Runs one automation now. Claims it first, so a second bot tick (or a second bot) can't run it at the same
 * time. Returns false when it was already running or skipped for too few players.
 */
export async function runAutomation(id: string, deps: AutomationDeps, opts: { force?: boolean } = {}): Promise<boolean> {
  const now = deps.now?.() ?? new Date();
  const a = await prisma.automation.findUnique({ where: { id }, include: { server: { select: { guildId: true, enabled: true } } } });
  if (!a) return false;
  const claim = await prisma.automation.updateMany({
    where: { id, OR: [{ runningSince: null }, { runningSince: { lt: new Date(now.getTime() - STALE_RUN_MS) } }] },
    data: { runningSince: now, lastRunAt: now, runRequested: false },
  });
  if (!claim.count) return false;
  if (a.runRequested) opts = { ...opts, force: true };
  try {
    const online = await prisma.playerPresence.findMany({ where: { serverId: a.serverId, online: true }, select: { gamertag: true }, take: 300 });
    if (!opts.force && online.length < a.minPlayers) return false;
    for (const step of automationSteps(a.steps)) await runStep(a, step, online.map((p) => p.gamertag), deps);
    return true;
  } finally {
    await prisma.automation.update({ where: { id }, data: { runningSince: null } }).catch(() => undefined);
  }
}

async function runStep(a: Automation & { server: { guildId: string } }, step: AutomationStep, online: string[], deps: AutomationDeps) {
  const send = (cmd: string) => deps.send(cmd).catch((err) => console.warn(`automation ${a.name}:`, err instanceof Error ? err.message : err));
  switch (step.kind) {
    case "command":
      await send(step.text);
      return;
    case "say": {
      const cmd = inGameSay(step.text);
      if (cmd) await send(cmd);
      return;
    }
    case "wait":
      await deps.sleep(step.seconds * 1000);
      return;
    case "kitAll":
      for (const p of online) await send(giveKitCommand(p, step.kit));
      return;
    case "kitRandom": {
      const pool = [...online];
      const pick = deps.pick ?? ((n: number) => Math.floor(Math.random() * n));
      for (let i = 0; i < step.count && pool.length; i++) {
        const [p] = pool.splice(pick(pool.length), 1);
        await send(giveKitCommand(p!, step.kit));
        await notify(a.server.guildId, "automation.drop", { PlayerName: p!, Kit: step.kit }, { serverIds: [a.serverId] });
      }
      return;
    }
  }
}

/** Automations due on this server now: schedule slots, intervals, and wipes that happened since the last run. */
export async function dueAutomations(serverId: string, now = new Date()): Promise<Automation[]> {
  const list = await prisma.automation.findMany({ where: { serverId, runningSince: null, OR: [{ runRequested: true }, { enabled: true, trigger: { in: ["schedule", "interval", "wipe"] } }] } });
  if (!list.length) return [];
  const wipe = list.some((a) => a.trigger === "wipe")
    ? await prisma.serverWipe.findFirst({ where: { serverId }, orderBy: { detectedAt: "desc" }, select: { detectedAt: true, saveCreated: true } })
    : null;
  // The first save KOBA ever sees isn't a wipe.
  const firstSeen = wipe ? (await prisma.serverWipe.count({ where: { serverId } })) <= 1 : true;
  return list.filter((a) => {
    if (a.runRequested) return true;
    if (a.trigger === "schedule") return dueSlot(a, now);
    if (a.trigger === "interval") return !a.lastRunAt || now.getTime() - a.lastRunAt.getTime() >= a.everyMinutes * 60_000 - 5_000;
    if (!wipe || firstSeen) return false;
    const at = wipe.detectedAt.getTime() + a.wipeDelayMin * 60_000;
    return now.getTime() >= at && now.getTime() - wipe.detectedAt.getTime() < WIPE_STALE_MS && (!a.lastRunAt || a.lastRunAt < wipe.detectedAt);
  });
}

/** Starts every due automation; each runs on its own so a long wait doesn't hold up the others. */
export async function automationsTick(serverId: string, deps: AutomationDeps): Promise<string[]> {
  const due = await dueAutomations(serverId, deps.now?.() ?? new Date());
  for (const a of due) void runAutomation(a.id, deps).catch((err) => console.error(`automation ${a.id}:`, err));
  return due.map((a) => a.id);
}

// ─── Skip Night ─────────────────────────────────────────────────────────────────────────────────────────

const VOTE = "vote:skipnight";

/** A player sent an emote: counts it as a Skip Night vote when it's the vote emote. Returns true when used. */
export async function skipNightVote(serverId: string, chat: QuickChat, deps: AutomationDeps): Promise<boolean> {
  const sn = await prisma.skipNight.findUnique({ where: { serverId }, include: { server: { select: { guildId: true } } } });
  if (!sn?.enabled || sn.emote !== chat.emote) return false;
  const now = deps.now?.() ?? new Date();
  const guildId = sn.server.guildId;
  const say = (key: string, values: Record<string, string>) => notify(guildId, `automation.${key}`, values, { serverIds: [serverId] });
  if (sn.lastSkipAt && now.getTime() - sn.lastSkipAt.getTime() < sn.cooldownMin * 60_000) {
    await say("skipCooldown", { PlayerName: chat.player, TimeLeft: timeLeft(sn.lastSkipAt.getTime() + sn.cooldownMin * 60_000 - now.getTime()) });
    return true;
  }
  // The vote window opens with the first vote; every vote lasts until it closes.
  const open = await prisma.playerCooldown.findFirst({ where: { serverId, system: VOTE, until: { gt: now } }, orderBy: { until: "desc" } });
  const until = open?.until ?? new Date(now.getTime() + sn.windowSec * 1000);
  const key = chat.player.trim().toLowerCase();
  await prisma.playerCooldown.upsert({
    where: { serverId_key_system: { serverId, key, system: VOTE } },
    create: { serverId, key, gamertag: chat.player, system: VOTE, until },
    update: { gamertag: chat.player, until },
  });
  const [votes, online] = await Promise.all([
    prisma.playerCooldown.count({ where: { serverId, system: VOTE, until: { gt: now } } }),
    prisma.playerPresence.count({ where: { serverId, online: true } }),
  ]);
  const needed = votesNeeded(sn, online);
  if (votes < needed) {
    await say("skipVote", { PlayerName: chat.player, Votes: String(votes), Needed: String(needed), Emote: emoteLabel(sn.emote) });
    return true;
  }
  const claim = await prisma.skipNight.updateMany({ where: { id: sn.id, lastSkipAt: sn.lastSkipAt }, data: { lastSkipAt: now } });
  if (!claim.count) return true;
  await prisma.playerCooldown.deleteMany({ where: { serverId, system: VOTE } });
  await deps.send(sn.command);
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { name: true } });
  await say("skipped", { Votes: String(votes), ServerName: server?.name ?? "" });
  return true;
}

export const votesNeeded = (sn: Pick<SkipNight, "percent" | "minVotes">, online: number) => Math.max(sn.minVotes, Math.ceil((online * sn.percent) / 100), 1);

// ─── Dashboard ──────────────────────────────────────────────────────────────────────────────────────────

const text = (v: unknown, max: number) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, max);
const int = (v: unknown, min: number, max: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export async function saveAutomation(serverId: string, input: Record<string, unknown>, id?: string) {
  const name = text(input.name, 40);
  if (!name) throw new UserError("bad_name", "Give the automation a name.");
  const trigger = String(input.trigger ?? "manual") as Trigger;
  if (!TRIGGERS.some((t) => t.id === trigger)) throw new UserError("bad_trigger", "Pick when it runs.");
  const steps = automationSteps(input.steps);
  if (!steps.length) throw new UserError("no_steps", "Add at least one step.");
  const waited = steps.reduce((n, s) => n + (s.kind === "wait" ? s.seconds : 0), 0);
  if (waited > MAX_TOTAL_WAIT_SEC) throw new UserError("too_long", "The waits add up to more than 3 hours.");
  for (const s of steps) if (s.kind === "say" && !inGameSay(s.text)) throw new UserError("too_long", `This message is too long for the game: "${s.text.slice(0, 40)}…"`);
  const times = (Array.isArray(input.times) ? input.times : []).map((t) => String(t).trim()).filter((t) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t)).slice(0, 24);
  if (trigger === "schedule" && !times.length) throw new UserError("no_times", "Add at least one time, like 18:00.");
  const timeZone = text(input.timeZone, 60) || "UTC";
  if (!isValidTimeZone(timeZone)) throw new UserError("bad_tz", "That time zone isn't known.");
  const days = [...new Set((Array.isArray(input.days) ? input.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  const data = {
    name,
    enabled: input.enabled !== false,
    steps: steps as unknown as Prisma.InputJsonValue,
    trigger,
    days,
    times,
    timeZone,
    everyMinutes: int(input.everyMinutes, 5, 10080, 60),
    wipeDelayMin: int(input.wipeDelayMin, 0, 720, 5),
    minPlayers: int(input.minPlayers, 0, 200, 0),
  };
  if (id) {
    if (!(await prisma.automation.findFirst({ where: { id, serverId } }))) throw new UserError("not_found", "That automation is gone.");
    return prisma.automation.update({ where: { id }, data });
  }
  if ((await prisma.automation.count({ where: { serverId } })) >= MAX_AUTOMATIONS) throw new UserError("too_many", `Up to ${MAX_AUTOMATIONS} automations per server.`);
  return prisma.automation.create({ data: { serverId, ...data } });
}

/** "Run now" from the dashboard: the bot picks it up within 30 seconds. */
export async function requestAutomationRun(serverId: string, id: string) {
  const n = await prisma.automation.updateMany({ where: { id, serverId }, data: { runRequested: true } });
  if (!n.count) throw new UserError("not_found", "That automation is gone.");
}

export async function saveSkipNight(serverId: string, input: Record<string, unknown>) {
  const emote = String(input.emote ?? "");
  if (!isEmote(emote)) throw new UserError("bad_emote", "Pick the vote emote.");
  const command = text(input.command, 200) || "env.time 8";
  const data = {
    enabled: input.enabled === true,
    emote,
    percent: int(input.percent, 1, 100, 50),
    minVotes: int(input.minVotes, 1, 100, 2),
    windowSec: int(input.windowSec, 15, 600, 60),
    command,
    cooldownMin: int(input.cooldownMin, 0, 1440, 20),
  };
  return prisma.skipNight.upsert({ where: { serverId }, create: { serverId, ...data }, update: data });
}

/** Ready-made automations to start from. Console commands not yet checked on RCE are marked in the name. */
export const AUTOMATION_PRESETS: { id: string; label: string; input: Record<string, unknown> }[] = [
  {
    id: "wipe",
    label: "Wipe day welcome",
    input: {
      name: "Wipe day welcome",
      trigger: "wipe",
      wipeDelayMin: 10,
      steps: [
        { kind: "say", text: "<#F5B700>Fresh wipe!</#F5B700> Starter kits in 1 minute. Good luck out there." },
        { kind: "wait", seconds: 60 },
        { kind: "kitAll", kit: "starter" },
        { kind: "say", text: "Starter kits sent. Link your gamertag in Discord for daily rewards." },
      ],
    },
  },
  {
    id: "drop",
    label: "Random drop every hour",
    input: { name: "Random drop", trigger: "interval", everyMinutes: 60, minPlayers: 5, steps: [{ kind: "kitRandom", kit: "drop", count: 1 }] },
  },
  {
    id: "weekend",
    label: "Weekend announcement",
    input: {
      name: "Weekend boost",
      trigger: "schedule",
      days: [5],
      times: ["18:00"],
      steps: [{ kind: "say", text: "<#22C55E>Weekend boost is on!</#22C55E> Enjoy the weekend." }],
    },
  },
  {
    id: "restart",
    label: "Restart warnings",
    input: {
      name: "Restart warnings",
      trigger: "schedule",
      times: ["05:50"],
      steps: [
        { kind: "say", text: "<#F80801>Server restart in 10 minutes.</#F80801>" },
        { kind: "wait", seconds: 300 },
        { kind: "say", text: "<#F80801>Server restart in 5 minutes.</#F80801>" },
        { kind: "wait", seconds: 240 },
        { kind: "say", text: "<#F80801>Server restart in 1 minute. Get somewhere safe.</#F80801>" },
      ],
    },
  },
];
