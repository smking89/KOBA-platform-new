import type { EventPlayer, EventRun, GameEvent, Prisma } from "@prisma/client";
import { prisma } from "./db";
import { giveKitCommand } from "./delivery";
import { applyChange } from "./economy";
import { emoteLabel, flatDistance, isEmote, killPlayerCommand, spawnCommand, teleportCommand, type QuickChat, type Vec3 } from "./emotes";
import { UserError } from "./errors";
import type { KillLine } from "./killfeed-template";
import { notify } from "./messages";
import { monumentAt, serverMonuments } from "./travel";
import { isValidTimeZone, localTime } from "./zones";

/**
 * KOBA events: mini-games and world events an owner sets up on the dashboard and starts by hand or on a
 * schedule. The bot drives them:
 *   - eventsTick() every 5 s: scheduled starts, joining → running, zone scoring, time running out.
 *   - eventsOnKill() for each kill line: team scores, gun game levels, ring eliminations, race kills.
 *   - eventsOnEmote() for each quick-chat line: joining, and Wipe Day Race monument goals.
 * Everything players see goes through notify() (Messages > Events, keys match.*).
 * Only one event runs per server at a time.
 */

export interface EventTypeInfo {
  id: string;
  label: string;
  blurb: string;
  /** Players join (or everyone online is in) and can win. */
  players: boolean;
  zone?: boolean;
  teams?: boolean;
  /** A world event: commands only, no players or prizes. */
  world?: boolean;
}

const TYPE_LIST = [
  { id: "ctz", label: "Capture the Zone", blurb: "Stand in the zone to score. Nobody scores while it's contested.", players: true, zone: true },
  { id: "tdm", label: "Team Deathmatch", blurb: "Two teams. First team to the target kills wins.", players: true, teams: true },
  { id: "kotr", label: "King of the Ring", blurb: "Everyone starts in the ring. Leave it or die and you're out. Last one in wins.", players: true, zone: true },
  { id: "gun_game", label: "Gun Game", blurb: "Every kill gives you the next kit. First through every kit wins.", players: true },
  { id: "aim_train", label: "Aim Train", blurb: "Most kills before time runs out wins.", players: true },
  { id: "scrims", label: "Scrims", blurb: "Two teams, rounds. Wipe the other team to win a round. First to the target rounds wins.", players: true, teams: true },
  { id: "wipe_race", label: "Wipe Day Race", blurb: "Everyone online races for goals: kills, a heli kill, reaching a monument. First to each goal wins its prize.", players: false },
  { id: "mystery_box", label: "Mystery Box", blurb: "KOBA spins the box: one player gets a random kit from your list.", players: true },
  { id: "crazy_cargo", label: "Crazy Cargo", blurb: "Several cargo ships at once.", players: false, world: true },
  { id: "docked_cargo", label: "Docked Cargo", blurb: "A cargo ship spawned where you choose, e.g. by the harbour.", players: false, world: true },
] as const;
export type GameEventType = (typeof TYPE_LIST)[number]["id"];
export const EVENT_TYPES: readonly EventTypeInfo[] = TYPE_LIST;
export const isEventType = (v: string): v is GameEventType => EVENT_TYPES.some((t) => t.id === v);
export const eventTypeInfo = (t: string) => EVENT_TYPES.find((x) => x.id === t) ?? EVENT_TYPES[0]!;

/** Unverified on RCE: the cargo ship's spawn name. Checked on the beta server with the rest of emotes.ts. */
export const CARGO_ENTITY = "cargoshiptest";
/** Victims that count as the patrol helicopter in kill lines (unverified). */
const HELI_VICTIM = /patrol ?heli|helicopter|heli$/i;

export type RaceGoal =
  | { kind: "kills"; count: number; prize: Prize }
  | { kind: "heli"; prize: Prize }
  | { kind: "monument"; monument: string; emote: string; prize: Prize };

export interface Prize {
  place?: number;
  currencyId?: string | null;
  amount?: number;
  kitName?: string | null;
}

export interface EventSettings {
  center?: Vec3 | null;
  radius?: number;
  spawnA?: Vec3 | null;
  spawnB?: Vec3 | null;
  target?: number;
  levels?: string[];
  kits?: string[];
  goals?: RaceGoal[];
  count?: number;
  spot?: Vec3 | null;
}

export interface EventState {
  teams?: [number, number];
  rounds?: [number, number];
  goals?: { winner: string | null }[];
  /** Mystery Box result, kept for the spin on Discord and the dashboard. */
  box?: { kits: string[]; kit: string; winner: string };
}

export interface EventDeps {
  send(command: string): Promise<unknown>;
  position(player: string): Promise<Vec3 | null>;
  sleep(ms: number): Promise<void>;
  now?: () => Date;
  /** Random whole number 0..n-1. */
  pick?: (n: number) => number;
}

const TEAM_NAMES = ["Red", "Blue"] as const;
const ACTIVE = ["joining", "running"];

// ─── Reading settings ───────────────────────────────────────────────────────────────────────────────────

const vec = (v: unknown): Vec3 | null => {
  const o = v as Partial<Vec3> | null;
  return o && [o.x, o.y, o.z].every((n) => typeof n === "number" && Number.isFinite(n)) ? { x: o.x!, y: o.y!, z: o.z! } : null;
};
const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim().slice(0, 60)).filter(Boolean).slice(0, max) : []);

export function prizeOf(v: unknown): Prize {
  const o = (v ?? {}) as Record<string, unknown>;
  const amount = Math.max(0, Math.min(1_000_000_000, Math.round(Number(o.amount) || 0)));
  return {
    place: Math.max(1, Math.min(3, Math.round(Number(o.place) || 1))),
    currencyId: typeof o.currencyId === "string" && o.currencyId ? o.currencyId : null,
    amount,
    kitName: typeof o.kitName === "string" && o.kitName.trim() ? o.kitName.trim().slice(0, 60) : null,
  };
}

export function eventSettings(json: unknown): EventSettings {
  const o = (json ?? {}) as Record<string, unknown>;
  const goals: RaceGoal[] = [];
  for (const g of Array.isArray(o.goals) ? (o.goals as Record<string, unknown>[]) : []) {
    const prize = prizeOf(g.prize);
    if (g.kind === "kills") goals.push({ kind: "kills", count: Math.max(1, Math.min(500, Math.round(Number(g.count) || 10))), prize });
    else if (g.kind === "heli") goals.push({ kind: "heli", prize });
    else if (g.kind === "monument" && typeof g.monument === "string" && typeof g.emote === "string") goals.push({ kind: "monument", monument: g.monument, emote: g.emote, prize });
  }
  return {
    center: vec(o.center),
    radius: Math.max(5, Math.min(300, Number(o.radius) || 25)),
    spawnA: vec(o.spawnA),
    spawnB: vec(o.spawnB),
    target: Math.max(1, Math.min(1000, Math.round(Number(o.target) || 10))),
    levels: strings(o.levels, 30),
    kits: strings(o.kits, 30),
    goals: goals.slice(0, 10),
    count: Math.max(1, Math.min(5, Math.round(Number(o.count) || 3))),
    spot: vec(o.spot),
  };
}

export const prizesOf = (json: unknown): Prize[] => (Array.isArray(json) ? json.map(prizeOf).slice(0, 3) : []);
const stateOf = (json: unknown): EventState => (json && typeof json === "object" ? (json as EventState) : {});

/** "Last player in the ring wins" etc., for the started message. */
export function goalText(e: Pick<GameEvent, "type" | "durationMin">, s: EventSettings): string {
  switch (e.type) {
    case "ctz":
      return `Hold the zone: first to ${s.target} points, or most points in ${e.durationMin} min`;
    case "tdm":
      return `First team to ${s.target} kills wins`;
    case "kotr":
      return "Last player in the ring wins";
    case "gun_game":
      return `Get a kill with each of the ${s.levels?.length ?? 0} kits to win`;
    case "aim_train":
      return `Most kills in ${e.durationMin} min wins`;
    case "scrims":
      return `First team to ${s.target} rounds wins`;
    case "wipe_race":
      return (s.goals ?? []).map(raceGoalLabel).join(", ");
    default:
      return "";
  }
}

export function raceGoalLabel(g: RaceGoal): string {
  if (g.kind === "kills") return `First to ${g.count} kills`;
  if (g.kind === "heli") return "First to take down the patrol heli";
  return `First to ${g.monument} and send "${emoteLabel(g.emote)}"`;
}

// ─── Starting ───────────────────────────────────────────────────────────────────────────────────────────

export async function activeRun(serverId: string) {
  return prisma.eventRun.findFirst({ where: { serverId, status: { in: ACTIVE } }, include: { event: true } });
}

/** Starts an event now (dashboard button or schedule). Checks who is online first. */
export async function startEvent(eventId: string, now = new Date()): Promise<EventRun> {
  const e = await prisma.gameEvent.findUnique({ where: { id: eventId }, include: { server: { select: { guildId: true } } } });
  if (!e) throw new UserError("not_found", "That event is gone.");
  if (await activeRun(e.serverId)) throw new UserError("busy", "Another event is running on this server. Stop it first.");
  const s = eventSettings(e.settings);
  const info = eventTypeInfo(e.type);
  const joinSec = info.players && e.type !== "wipe_race" ? e.joinSec : 0;
  const run = await prisma.eventRun.create({
    data: { eventId: e.id, serverId: e.serverId, joinUntil: new Date(now.getTime() + joinSec * 1000), state: initialState(e, s) as Prisma.InputJsonValue },
  });
  await prisma.gameEvent.update({ where: { id: e.id }, data: { lastRunAt: now } });
  const online = await prisma.playerPresence.count({ where: { serverId: e.serverId, online: true } });
  if (online < e.minPlayers) {
    await cancel(run, e, `only ${online} of ${e.minPlayers} players online`, now);
    return (await prisma.eventRun.findUnique({ where: { id: run.id } }))!;
  }
  if (joinSec > 0) {
    await notify(e.server.guildId, "match.joinOpen", { EventName: e.name, Seconds: String(joinSec), HowToJoin: e.joinEmote ? `send the emote "${emoteLabel(e.joinEmote)}"` : "just be online" }, { serverIds: [e.serverId] });
  }
  return run;
}

function initialState(e: GameEvent, s: EventSettings): EventState {
  if (e.type === "tdm") return { teams: [0, 0] };
  if (e.type === "scrims") return { rounds: [0, 0] };
  if (e.type === "wipe_race") return { goals: (s.goals ?? []).map(() => ({ winner: null })) };
  return {};
}

async function cancel(run: EventRun, e: GameEvent & { server?: { guildId: string } }, reason: string, now: Date) {
  const guildId = e.server?.guildId ?? (await prisma.gameServer.findUnique({ where: { id: e.serverId }, select: { guildId: true } }))!.guildId;
  await prisma.eventRun.update({ where: { id: run.id }, data: { status: "cancelled", endedAt: now, result: { reason } } });
  await notify(guildId, "match.cancelled", { EventName: e.name, Reason: reason }, { serverIds: [e.serverId] });
}

/** Stops the running event without prizes (dashboard). */
export async function stopEvent(serverId: string, now = new Date()) {
  const run = await activeRun(serverId);
  if (!run) return false;
  await cancel(run, run.event, "stopped by staff", now);
  return true;
}

/** Events whose schedule says they start now (within the last 5 minutes and not yet run for that slot). */
export function dueSlot(e: Pick<GameEvent, "days" | "times" | "timeZone" | "lastRunAt">, now: Date): boolean {
  if (!e.times.length) return false;
  const tz = isValidTimeZone(e.timeZone) ? e.timeZone : "UTC";
  const { day, minute } = localTime(now, tz);
  for (const t of e.times) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (!m) continue;
    const at = Number(m[1]) * 60 + Number(m[2]);
    const ago = minute - at;
    if (ago < 0 || ago >= 5) continue;
    if (e.days.length && !e.days.includes(day)) continue;
    // Not already started for this slot.
    if (e.lastRunAt && now.getTime() - e.lastRunAt.getTime() < (ago + 1) * 60_000) continue;
    return true;
  }
  return false;
}

// ─── The tick ───────────────────────────────────────────────────────────────────────────────────────────

export async function eventsTick(serverId: string, deps: EventDeps): Promise<void> {
  const now = deps.now?.() ?? new Date();
  let run = await activeRun(serverId);
  if (!run) {
    const events = await prisma.gameEvent.findMany({ where: { serverId, enabled: true, NOT: { times: { isEmpty: true } } } });
    const due = events.find((e) => dueSlot(e, now));
    if (!due) return;
    await startEvent(due.id, now).catch((err) => {
      if (!(err instanceof UserError)) throw err;
    });
    run = await activeRun(serverId);
    if (!run) return;
  }
  const guildId = (await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } }))!.guildId;
  const ctx: Ctx = { run, e: run.event, s: eventSettings(run.event.settings), guildId, deps, now };
  if (run.status === "joining") {
    if (now < run.joinUntil) return;
    await begin(ctx);
    return;
  }
  if (run.endsAt && now >= run.endsAt) {
    await finishOnTime(ctx);
    return;
  }
  if (run.event.type === "ctz") await ctzTick(ctx);
  if (run.event.type === "kotr") await kotrTick(ctx);
}

interface Ctx {
  run: EventRun;
  e: GameEvent;
  s: EventSettings;
  guildId: string;
  deps: EventDeps;
  now: Date;
}

const say = (ctx: Ctx, key: string, values: Record<string, string>) => notify(ctx.guildId, `match.${key}`, { EventName: ctx.e.name, ...values }, { serverIds: [ctx.e.serverId] });
const pick = (ctx: Ctx, n: number) => (ctx.deps.pick ? ctx.deps.pick(n) : Math.floor(Math.random() * n));

async function onlineNames(serverId: string) {
  return prisma.playerPresence.findMany({ where: { serverId, online: true }, select: { key: true, gamertag: true }, take: 200 });
}

/** Joining closed: sort out players and teams, send them in, start the clock. */
async function begin(ctx: Ctx) {
  const { run, e, s, deps } = ctx;
  const info = eventTypeInfo(e.type);

  if (info.world) {
    if (e.type === "crazy_cargo") for (let i = 0; i < (s.count ?? 3); i++) await deps.send(`spawn ${CARGO_ENTITY}`);
    if (e.type === "docked_cargo" && s.spot) await deps.send(spawnCommand(CARGO_ENTITY, s.spot));
    await prisma.eventRun.update({ where: { id: run.id }, data: { status: "ended", endedAt: ctx.now, result: { world: true } } });
    await say(ctx, "started", { Players: "everyone", Goal: e.type === "crazy_cargo" ? `${s.count} cargo ships are out` : "A cargo ship is docked" });
    return;
  }

  if (e.type === "wipe_race") {
    await prisma.eventRun.update({ where: { id: run.id }, data: { status: "running", endsAt: new Date(ctx.now.getTime() + e.durationMin * 60_000) } });
    await say(ctx, "started", { Players: "everyone online", Goal: goalText(e, s) });
    return;
  }

  // Everyone online joins when there's no join emote.
  if (!e.joinEmote) {
    const online = await onlineNames(e.serverId);
    if (online.length) await prisma.eventPlayer.createMany({ data: online.map((p) => ({ runId: run.id, key: p.key, gamertag: p.gamertag })), skipDuplicates: true });
  }
  const players = await prisma.eventPlayer.findMany({ where: { runId: run.id }, orderBy: { joinedAt: "asc" } });
  const need = e.type === "mystery_box" ? 1 : Math.max(2, Math.min(e.minPlayers, 100));
  if (players.length < need) {
    await cancel(run, e, `only ${players.length} of ${need} players joined`, ctx.now);
    return;
  }

  if (e.type === "mystery_box") {
    await mysteryBox(ctx, players);
    return;
  }

  // Teams: alternate, so they stay even.
  if (info.teams) {
    const shuffled = [...players];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = pick(ctx, i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }
    for (let i = 0; i < shuffled.length; i++) await prisma.eventPlayer.update({ where: { id: shuffled[i]!.id }, data: { team: i % 2 } });
  }
  const fresh = await prisma.eventPlayer.findMany({ where: { runId: run.id } });
  await sendIn(ctx, fresh);
  await prisma.eventRun.update({ where: { id: run.id }, data: { status: "running", endsAt: new Date(ctx.now.getTime() + e.durationMin * 60_000) } });
  await say(ctx, "started", { Players: String(fresh.length), Goal: goalText(e, s) });
}

/** Where each player starts: their team's spawn, else the arena centre; plus the start kit. */
async function sendIn(ctx: Ctx, players: EventPlayer[]) {
  const { e, s, deps } = ctx;
  for (const p of players) {
    const spot = (p.team === 1 ? s.spawnB : s.spawnA) ?? s.center ?? null;
    if (spot) await deps.send(teleportCommand(p.gamertag, spot));
    const kit = e.type === "gun_game" ? s.levels?.[p.level] : e.kitName;
    if (kit) {
      if (spot) await deps.sleep(500);
      await deps.send(giveKitCommand(p.gamertag, kit));
    }
  }
}

async function mysteryBox(ctx: Ctx, players: EventPlayer[]) {
  const kits = ctx.s.kits ?? [];
  if (!kits.length) {
    await cancel(ctx.run, ctx.e, "the box has no kits", ctx.now);
    return;
  }
  const winner = players[pick(ctx, players.length)]!;
  const kit = kits[pick(ctx, kits.length)]!;
  await ctx.deps.send(giveKitCommand(winner.gamertag, kit));
  const state: EventState = { box: { kits, kit, winner: winner.gamertag } };
  await prisma.eventRun.update({ where: { id: ctx.run.id }, data: { status: "ended", endedAt: ctx.now, state: state as Prisma.InputJsonValue, result: { winners: [{ gamertag: winner.gamertag, prize: kit }] } } });
  await notify(ctx.guildId, "match.mysteryBox", { PlayerName: winner.gamertag, Kit: kit, Kits: kits.join(", ") }, { serverIds: [ctx.e.serverId] });
}

// ─── Zones ──────────────────────────────────────────────────────────────────────────────────────────────

async function insideZone(ctx: Ctx, players: EventPlayer[]) {
  const c = ctx.s.center;
  if (!c) return { inside: [] as EventPlayer[], outside: [] as EventPlayer[] };
  const inside: EventPlayer[] = [];
  const outside: EventPlayer[] = [];
  for (const p of players) {
    const pos = await ctx.deps.position(p.gamertag);
    if (!pos) continue;
    (flatDistance(pos, c) <= ctx.s.radius! ? inside : outside).push(p);
  }
  return { inside, outside };
}

async function ctzTick(ctx: Ctx) {
  const players = await prisma.eventPlayer.findMany({ where: { runId: ctx.run.id, out: false } });
  const { inside } = await insideZone(ctx, players);
  // Contested: more than one player in the zone, nobody scores.
  if (inside.length !== 1) return;
  const p = await prisma.eventPlayer.update({ where: { id: inside[0]!.id }, data: { score: { increment: 1 } } });
  if (p.score >= ctx.s.target!) await win(ctx, [p]);
}

async function kotrTick(ctx: Ctx) {
  const players = await prisma.eventPlayer.findMany({ where: { runId: ctx.run.id, out: false } });
  const { outside } = await insideZone(ctx, players);
  for (const p of outside) await knockOut(ctx, p);
}

async function knockOut(ctx: Ctx, p: EventPlayer) {
  const done = await prisma.eventPlayer.updateMany({ where: { id: p.id, out: false }, data: { out: true } });
  if (!done.count) return;
  const left = await prisma.eventPlayer.findMany({ where: { runId: ctx.run.id, out: false } });
  await say(ctx, "out", { PlayerName: p.gamertag, Left: String(left.length) });
  if (left.length === 1) await win(ctx, left);
  else if (left.length === 0) await finish(ctx, []);
}

// ─── Kills and emotes ───────────────────────────────────────────────────────────────────────────────────

const keyOf = (name: string) => name.trim().toLowerCase();

export async function eventsOnKill(serverId: string, kill: Pick<KillLine, "killer" | "victim" | "pve">, deps: EventDeps): Promise<void> {
  const run = await activeRun(serverId);
  if (!run || run.status !== "running") return;
  const now = deps.now?.() ?? new Date();
  const guildId = (await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } }))!.guildId;
  const ctx: Ctx = { run, e: run.event, s: eventSettings(run.event.settings), guildId, deps, now };
  const killerKey = keyOf(kill.killer);
  const victimKey = keyOf(kill.victim);
  const suicide = killerKey === victimKey;

  if (run.event.type === "wipe_race") return raceKill(ctx, kill, suicide);

  const [killer, victim] = await Promise.all([
    prisma.eventPlayer.findUnique({ where: { runId_key: { runId: run.id, key: killerKey } } }),
    prisma.eventPlayer.findUnique({ where: { runId_key: { runId: run.id, key: victimKey } } }),
  ]);
  switch (run.event.type) {
    case "kotr":
      if (victim && !victim.out) await knockOut(ctx, victim);
      return;
    case "aim_train":
      if (killer && !suicide) await prisma.eventPlayer.update({ where: { id: killer.id }, data: { score: { increment: 1 } } });
      return;
    case "gun_game": {
      if (!killer || !victim || suicide) return;
      const levels = ctx.s.levels ?? [];
      const next = killer.level + 1;
      const p = await prisma.eventPlayer.update({ where: { id: killer.id }, data: { level: next, score: { increment: 1 } } });
      if (next >= levels.length) return win(ctx, [p]);
      await deps.send(giveKitCommand(killer.gamertag, levels[next]!));
      await say(ctx, "level", { PlayerName: killer.gamertag, Level: String(next + 1), Levels: String(levels.length) });
      return;
    }
    case "tdm": {
      if (!killer || !victim || suicide || killer.team === victim.team) return;
      await prisma.eventPlayer.update({ where: { id: killer.id }, data: { score: { increment: 1 } } });
      const st = stateOf((await prisma.eventRun.findUnique({ where: { id: run.id } }))!.state);
      const teams: [number, number] = st.teams ?? [0, 0];
      teams[killer.team] = (teams[killer.team] ?? 0) + 1;
      await prisma.eventRun.update({ where: { id: run.id }, data: { state: { ...st, teams } as Prisma.InputJsonValue } });
      if (teams[killer.team]! >= ctx.s.target!) await winTeam(ctx, killer.team);
      return;
    }
    case "scrims": {
      if (!victim || victim.out) return;
      if (killer && !suicide && killer.team !== victim.team) await prisma.eventPlayer.update({ where: { id: killer.id }, data: { score: { increment: 1 } } });
      await prisma.eventPlayer.update({ where: { id: victim.id }, data: { out: true } });
      const alive = await prisma.eventPlayer.count({ where: { runId: run.id, team: victim.team, out: false } });
      if (alive > 0) return;
      const other = victim.team === 0 ? 1 : 0;
      const st = stateOf((await prisma.eventRun.findUnique({ where: { id: run.id } }))!.state);
      const rounds: [number, number] = st.rounds ?? [0, 0];
      rounds[other] = (rounds[other] ?? 0) + 1;
      await prisma.eventRun.update({ where: { id: run.id }, data: { state: { ...st, rounds } as Prisma.InputJsonValue } });
      await say(ctx, "round", { Team: TEAM_NAMES[other], Score: `${rounds[0]} - ${rounds[1]}` });
      if (rounds[other]! >= ctx.s.target!) return winTeam(ctx, other);
      // Next round: everyone back in, at their spawns, with the kit. The living are killed first so nobody keeps loot.
      await prisma.eventPlayer.updateMany({ where: { runId: run.id }, data: { out: false } });
      const all = await prisma.eventPlayer.findMany({ where: { runId: run.id } });
      for (const p of all.filter((x) => x.team === other)) await deps.send(killPlayerCommand(p.gamertag));
      await deps.sleep(3000);
      await sendIn(ctx, all);
      return;
    }
  }
}

async function raceKill(ctx: Ctx, kill: Pick<KillLine, "killer" | "victim" | "pve">, suicide: boolean) {
  const goals = ctx.s.goals ?? [];
  const killer = kill.killer.trim();
  if (!killer || suicide) return;
  const heli = HELI_VICTIM.test(kill.victim);
  let score = 0;
  if (!kill.pve) {
    const p = await prisma.eventPlayer.upsert({
      where: { runId_key: { runId: ctx.run.id, key: keyOf(killer) } },
      create: { runId: ctx.run.id, key: keyOf(killer), gamertag: killer, score: 1 },
      update: { score: { increment: 1 } },
    });
    score = p.score;
  }
  for (let i = 0; i < goals.length; i++) {
    const g = goals[i]!;
    if ((g.kind === "kills" && !kill.pve && score >= g.count) || (g.kind === "heli" && heli)) await claimGoal(ctx, i, killer);
  }
}

/** Joins an event, or claims a Wipe Day Race monument goal. Returns true when the emote was used here. */
export async function eventsOnEmote(serverId: string, chat: QuickChat, deps: EventDeps): Promise<boolean> {
  const run = await activeRun(serverId);
  if (!run) return false;
  const now = deps.now?.() ?? new Date();
  if (run.status === "joining" && run.event.joinEmote === chat.emote) {
    await prisma.eventPlayer.upsert({
      where: { runId_key: { runId: run.id, key: keyOf(chat.player) } },
      create: { runId: run.id, key: keyOf(chat.player), gamertag: chat.player },
      update: {},
    });
    return true;
  }
  if (run.status !== "running" || run.event.type !== "wipe_race") return false;
  const s = eventSettings(run.event.settings);
  const goals = s.goals ?? [];
  const st = stateOf(run.state);
  const open = goals.map((g, i) => ({ g, i })).filter(({ g, i }) => g.kind === "monument" && g.emote === chat.emote && !st.goals?.[i]?.winner);
  if (!open.length) return false;
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true, monuments: true } });
  const pos = await deps.position(chat.player);
  if (!server || !pos) return true;
  const ctx: Ctx = { run, e: run.event, s, guildId: server.guildId, deps, now };
  for (const { g, i } of open) {
    if (g.kind === "monument" && monumentAt(serverMonuments(server.monuments), pos, [g.monument])) {
      await claimGoal(ctx, i, chat.player);
      break;
    }
  }
  return true;
}

async function claimGoal(ctx: Ctx, index: number, player: string) {
  // Row lock, so two kills at once can't both claim the same goal.
  const goals = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "EventRun" WHERE id = ${ctx.run.id} FOR UPDATE`;
    const fresh = await tx.eventRun.findUnique({ where: { id: ctx.run.id } });
    if (!fresh || fresh.status !== "running") return null;
    const st = stateOf(fresh.state);
    const list = st.goals ?? (ctx.s.goals ?? []).map(() => ({ winner: null }));
    if (list[index]?.winner) return null;
    list[index] = { winner: player };
    const all = list.every((x) => x.winner);
    await tx.eventRun.update({
      where: { id: fresh.id },
      data: { state: { ...st, goals: list } as Prisma.InputJsonValue, ...(all ? { status: "ended", endedAt: ctx.now, result: { goals: list } as Prisma.InputJsonValue } : {}) },
    });
    return list;
  });
  if (!goals) return;
  const g = ctx.s.goals![index]!;
  const prize = await givePrize(ctx, player, g.prize);
  await say(ctx, "goal", { PlayerName: player, Goal: raceGoalLabel(g), Prize: prize || "bragging rights" });
}

// ─── Ending ─────────────────────────────────────────────────────────────────────────────────────────────

async function finishOnTime(ctx: Ctx) {
  const { e, run } = ctx;
  if (e.type === "wipe_race") {
    const st = stateOf(run.state);
    await prisma.eventRun.update({ where: { id: run.id }, data: { status: "ended", endedAt: ctx.now, result: { goals: st.goals ?? [] } as Prisma.InputJsonValue } });
    if (!(st.goals ?? []).some((g) => g.winner)) await say(ctx, "noWinner", {});
    return;
  }
  if (e.type === "tdm" || e.type === "scrims") {
    const st = stateOf(run.state);
    const s = (e.type === "tdm" ? st.teams : st.rounds) ?? [0, 0];
    if (s[0] === s[1]) return finish(ctx, []);
    return winTeam(ctx, s[0] > s[1] ? 0 : 1);
  }
  const players = await prisma.eventPlayer.findMany({ where: { runId: run.id, ...(e.type === "kotr" ? { out: false } : {}) } });
  if (e.type === "kotr") return players.length ? win(ctx, players) : finish(ctx, []);
  const value = (p: EventPlayer) => (e.type === "gun_game" ? p.level : p.score);
  const ranked = players.filter((p) => value(p) > 0).sort((a, b) => value(b) - value(a) || a.joinedAt.getTime() - b.joinedAt.getTime());
  // Places 1 to 3, by score.
  return finish(ctx, ranked.slice(0, 3).map((p, i) => ({ p, place: i + 1 })));
}

/** One winner (or several sharing first place). */
const win = (ctx: Ctx, players: EventPlayer[]) => finish(ctx, players.map((p) => ({ p, place: 1 })));

async function winTeam(ctx: Ctx, team: number) {
  const players = await prisma.eventPlayer.findMany({ where: { runId: ctx.run.id, team } });
  return finish(ctx, players.map((p) => ({ p, place: 1 })), TEAM_NAMES[team]);
}

async function finish(ctx: Ctx, places: { p: EventPlayer; place: number }[], teamName?: string) {
  const ok = await prisma.eventRun.updateMany({ where: { id: ctx.run.id, status: "running" }, data: { status: "ended", endedAt: ctx.now } });
  if (!ok.count) return;
  if (!places.length) {
    await prisma.eventRun.update({ where: { id: ctx.run.id }, data: { result: { winners: [] } } });
    await say(ctx, "noWinner", {});
    return;
  }
  const prizes = prizesOf(ctx.e.prizes);
  const winners: { gamertag: string; place: number; prize: string }[] = [];
  for (const { p, place } of places) {
    const prize = prizes.find((x) => x.place === place);
    winners.push({ gamertag: p.gamertag, place, prize: prize ? await givePrize(ctx, p.gamertag, prize) : "" });
  }
  await prisma.eventRun.update({ where: { id: ctx.run.id }, data: { result: { winners, team: teamName ?? null } } });
  const first = winners.filter((w) => w.place === 1);
  await say(ctx, "winner", { Winner: teamName ? `Team ${teamName}` : first.map((w) => w.gamertag).join(", "), Prize: first[0]?.prize || "bragging rights" });
}

/** Gives a prize: the kit over the console, the money to the linked Discord member. Returns what was given. */
async function givePrize(ctx: Ctx, gamertag: string, prize: Prize): Promise<string> {
  const given: string[] = [];
  if (prize.kitName) {
    await ctx.deps.send(giveKitCommand(gamertag, prize.kitName)).catch(() => undefined);
    given.push(`${prize.kitName} kit`);
  }
  if (prize.currencyId && prize.amount) {
    const currency = await prisma.currency.findFirst({ where: { id: prize.currencyId, guildId: ctx.guildId } });
    const link = currency ? await prisma.playerLink.findFirst({ where: { guildId: ctx.guildId, gamertag: { equals: gamertag, mode: "insensitive" } } }) : null;
    if (currency && link) {
      await prisma.$transaction((tx) => applyChange(tx, currency, link.discordId, prize.amount!, "event_prize", { refId: ctx.run.id, note: ctx.e.name }));
      given.push(`${prize.amount.toLocaleString("en-US")} ${currency.name}`);
    } else if (currency) {
      given.push(`${prize.amount.toLocaleString("en-US")} ${currency.name} (link your gamertag to claim)`);
    }
  }
  return given.join(" + ");
}

// ─── Dashboard ──────────────────────────────────────────────────────────────────────────────────────────

export const MAX_EVENTS = 40;

const text = (v: unknown, max: number) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, max);
const int = (v: unknown, min: number, max: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export async function saveGameEvent(serverId: string, input: Record<string, unknown>, id?: string) {
  const name = text(input.name, 40);
  if (!name) throw new UserError("bad_name", "Give the event a name.");
  const type = String(input.type ?? "");
  if (!isEventType(type)) throw new UserError("bad_type", "Pick an event type.");
  const s = eventSettings(input.settings);
  const info = eventTypeInfo(type);
  if (info.zone && !s.center) throw new UserError("no_zone", "Set the zone's centre (Grab spot).");
  if (type === "gun_game" && (s.levels?.length ?? 0) < 2) throw new UserError("no_levels", "Gun Game needs at least 2 kits, one per level.");
  if (type === "mystery_box" && !s.kits?.length) throw new UserError("no_kits", "Put at least one kit in the box.");
  if (type === "wipe_race" && !s.goals?.length) throw new UserError("no_goals", "Add at least one race goal.");
  if (type === "docked_cargo" && !s.spot) throw new UserError("no_spot", "Set where the cargo ship docks.");
  const joinEmote = text(input.joinEmote, 120) || null;
  if (joinEmote && !isEmote(joinEmote)) throw new UserError("bad_emote", "Pick a join emote.");
  const times = (Array.isArray(input.times) ? input.times : []).map((t) => String(t).trim()).filter((t) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t)).slice(0, 12);
  const days = (Array.isArray(input.days) ? input.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  const timeZone = text(input.timeZone, 60) || "UTC";
  if (!isValidTimeZone(timeZone)) throw new UserError("bad_tz", "That time zone isn't known.");
  const data = {
    name,
    type,
    enabled: input.enabled !== false,
    settings: s as unknown as Prisma.InputJsonValue,
    prizes: prizesOf(input.prizes) as unknown as Prisma.InputJsonValue,
    minPlayers: int(input.minPlayers, 1, 100, 2),
    joinEmote,
    joinSec: int(input.joinSec, 10, 600, 60),
    durationMin: int(input.durationMin, 1, 1440, 15),
    kitName: text(input.kitName, 60) || null,
    days: [...new Set(days)].sort(),
    times,
    timeZone,
  };
  if (id) {
    if (!(await prisma.gameEvent.findFirst({ where: { id, serverId } }))) throw new UserError("not_found", "That event is gone.");
    return prisma.gameEvent.update({ where: { id }, data });
  }
  if ((await prisma.gameEvent.count({ where: { serverId } })) >= MAX_EVENTS) throw new UserError("too_many", `Up to ${MAX_EVENTS} events per server.`);
  return prisma.gameEvent.create({ data: { serverId, ...data } });
}

/** Ready-made events an owner can add with one tap and then adjust. */
export const EVENT_PRESETS: { id: string; label: string; input: Record<string, unknown> }[] = [
  { id: "kotr", label: "King of the Ring, 10 min", input: { name: "King of the Ring", type: "kotr", minPlayers: 4, joinSec: 90, durationMin: 10, settings: { radius: 20 } } },
  { id: "tdm", label: "Team Deathmatch to 25", input: { name: "Team Deathmatch", type: "tdm", minPlayers: 6, joinSec: 90, durationMin: 20, settings: { target: 25 } } },
  { id: "gun_game", label: "Gun Game", input: { name: "Gun Game", type: "gun_game", minPlayers: 4, joinSec: 90, durationMin: 20, settings: { levels: [] } } },
  { id: "wipe_race", label: "Wipe Day Race", input: { name: "Wipe Day Race", type: "wipe_race", minPlayers: 1, durationMin: 180, settings: { goals: [{ kind: "kills", count: 10, prize: {} }, { kind: "heli", prize: {} }] } } },
  { id: "mystery_box", label: "Mystery Box", input: { name: "Mystery Box", type: "mystery_box", minPlayers: 5, joinSec: 60, settings: { kits: [] } } },
  { id: "crazy_cargo", label: "Crazy Cargo, 3 ships", input: { name: "Crazy Cargo", type: "crazy_cargo", minPlayers: 10, settings: { count: 3 } } },
];

/** Past runs for the dashboard. */
export async function recentRuns(serverId: string, take = 20) {
  return prisma.eventRun.findMany({ where: { serverId }, orderBy: { startedAt: "desc" }, take, include: { event: { select: { name: true, type: true } }, _count: { select: { players: true } } } });
}

