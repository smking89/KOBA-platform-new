import type { Currency, EconomyRules } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { applyChange, getOrCreateWallet, walletCurrency } from "./economy";
import type { KillLine } from "./killfeed-template";
import { prizesFromText } from "./kill-race";

/**
 * Extra earning and losing rules (ASTRObot parity): bank, death penalty, playtime pay, login streak
 * and kill streak rewards. Settings live on the dashboard Currencies page.
 */

export type { EconomyRules };

export interface Milestone {
  /** Days for the login streak, kills for the kill streak. */
  at: number;
  amount: number;
}

export function parseMilestones(raw: unknown, key: "days" | "kills"): Milestone[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<number, number>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const at = Math.round(Number((r as Record<string, unknown>)[key]));
    const amount = Math.round(Number((r as Record<string, unknown>).amount));
    if (at >= 1 && at <= 1000 && amount >= 1 && amount <= 10_000_000) out.set(at, amount);
  }
  return [...out].sort((a, b) => a[0] - b[0]).slice(0, 20).map(([at, amount]) => ({ at, amount }));
}

/** "3:250, 5:500" → milestones (the text box on the dashboard). */
export function milestonesFromText(text: string, key: "days" | "kills"): { [k: string]: number }[] {
  return parseMilestones(
    String(text ?? "")
      .split(/[,\n]+/)
      .map((p) => p.split(/[:=]/).map((x) => x.trim()))
      .filter((p) => p.length === 2)
      .map(([a, b]) => ({ [key]: Number(a), amount: Number(b) })),
    key,
  ).map((m) => ({ [key]: m.at, amount: m.amount }));
}

export const milestonesText = (raw: unknown, key: "days" | "kills") =>
  parseMilestones(raw, key)
    .map((m) => `${m.at}:${m.amount}`)
    .join(", ");

export async function getEconomyRules(guildId: string): Promise<EconomyRules | null> {
  return prisma.economyRules.findUnique({ where: { guildId } });
}

export async function saveEconomyRules(guildId: string, input: Record<string, unknown>) {
  const int = (v: unknown, min: number, max: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const currencies = new Set((await prisma.currency.findMany({ where: { guildId }, select: { id: true } })).map((c) => c.id));
  const cur = (v: unknown) => (typeof v === "string" && currencies.has(v) ? v : null);
  const bankMaxRaw = String(input.bankMax ?? "").trim();
  const data = {
    bankOn: input.bankOn === true,
    bankMax: bankMaxRaw ? int(bankMaxRaw, 0, 2_000_000_000, 0) : null,
    deathPct: int(input.deathPct, 0, 50, 0),
    deathPvpOnly: input.deathPvpOnly === true,
    deathCurrencyId: cur(input.deathCurrencyId),
    playtimeOn: input.playtimeOn === true,
    playtimeMinutes: Math.max(5, Math.round(int(input.playtimeMinutes, 5, 1440, 30) / 5) * 5),
    playtimeAmount: int(input.playtimeAmount, 1, 1_000_000, 50),
    playtimeCurrencyId: cur(input.playtimeCurrencyId),
    streakOn: input.streakOn === true,
    streakMinutes: int(input.streakMinutes, 5, 720, 30),
    streakMilestones: milestonesFromText(String(input.streakMilestones ?? ""), "days"),
    streakCurrencyId: cur(input.streakCurrencyId),
    killstreakOn: input.killstreakOn === true,
    killstreakMilestones: milestonesFromText(String(input.killstreakMilestones ?? ""), "kills"),
    killstreakCurrencyId: cur(input.killstreakCurrencyId),
    raceOn: input.raceOn === true,
    raceChannelId: typeof input.raceChannelId === "string" && /^\d{5,25}$/.test(input.raceChannelId) ? input.raceChannelId : null,
    raceDays: int(input.raceDays, 1, 30, 7),
    raceCurrencyId: cur(input.raceCurrencyId),
    racePrizes: prizesFromText(String(input.racePrizes ?? "")),
  };
  if (data.raceOn && !data.raceChannelId) throw new UserError("channel", "Pick the channel for the kill race card.");
  if (data.playtimeOn && !data.playtimeCurrencyId) throw new UserError("currency", "Pick the currency playtime pays in.");
  if (data.streakOn && !data.streakCurrencyId) throw new UserError("currency", "Pick the currency the login streak pays in.");
  if (data.killstreakOn && !data.killstreakCurrencyId) throw new UserError("currency", "Pick the currency kill streaks pay in.");
  if (data.deathPct > 0 && !data.deathCurrencyId) throw new UserError("currency", "Pick the currency the death penalty takes.");
  return prisma.economyRules.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

// ─── Bank ───────────────────────────────────────────────────────────────────────────────────────────────

/** Wallet and bank for each currency the player can bank. */
export async function bankView(guildId: string, discordId: string) {
  const rules = await getEconomyRules(guildId);
  if (!rules?.bankOn) throw new UserError("bank_off", "The bank is off on this server.");
  const currencies = await prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: { sortOrder: "asc" } });
  const rows: { currency: Currency; wallet: number; bank: number }[] = [];
  for (const c of currencies) {
    const real = await walletCurrency(prisma, c);
    const w = await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId: real.id, discordId } } });
    rows.push({ currency: c, wallet: w?.balance ?? 0, bank: w?.bank ?? 0 });
  }
  return { rules, rows };
}

/** Moves coins between wallet and bank. Positive = deposit, negative = withdraw. */
export async function moveBank(guildId: string, discordId: string, currencyName: string, amount: number) {
  const rules = await getEconomyRules(guildId);
  if (!rules?.bankOn) throw new UserError("bank_off", "The bank is off on this server.");
  if (!Number.isInteger(amount) || amount === 0) throw new UserError("bad_amount", "Type a whole number above 0.");
  const shown = await prisma.currency.findFirst({ where: { guildId, archived: false, name: { equals: currencyName.trim(), mode: "insensitive" } } });
  if (!shown) throw new UserError("no_currency", `No currency called "${currencyName.trim()}".`);
  return prisma.$transaction(async (tx) => {
    const real = await walletCurrency(tx, shown);
    const wallet = await getOrCreateWallet(tx, shown, discordId);
    if (amount > 0) {
      if (rules.bankMax != null && wallet.bank + amount > rules.bankMax) throw new UserError("bank_full", `You can bank up to ${rules.bankMax.toLocaleString("en-US")} ${shown.name}.`);
      await applyChange(tx, shown, discordId, -amount, "bank_in", { note: "to bank" });
      await tx.wallet.update({ where: { id: wallet.id }, data: { bank: { increment: amount } } });
    } else {
      const res = await tx.wallet.updateMany({ where: { id: wallet.id, bank: { gte: -amount } }, data: { bank: { decrement: -amount } } });
      if (!res.count) throw new UserError("bank_low", `You don't have that much ${shown.name} in the bank.`);
      await applyChange(tx, shown, discordId, -amount, "bank_out", { note: "from bank" });
    }
    return tx.wallet.findUniqueOrThrow({ where: { currencyId_discordId: { currencyId: real.id, discordId } } });
  });
}

// ─── Kills: death penalty and kill streaks ──────────────────────────────────────────────────────────────

const linkOf = (guildId: string, gamertag: string) => prisma.playerLink.findFirst({ where: { guildId, gamertag: { equals: gamertag.trim(), mode: "insensitive" } } });

/**
 * After a kill is recorded: the linked victim loses deathPct of their wallet (never the bank), and a
 * linked killer is paid when their PvP streak reaches a milestone. Returns lines for the log.
 */
export async function economyOnKill(guildId: string, kill: Pick<KillLine, "killer" | "victim" | "pve" | "killerKind" | "victimKind">): Promise<string[]> {
  const rules = await getEconomyRules(guildId);
  if (!rules) return [];
  const out: string[] = [];
  const victimPlayer = !kill.victimKind || kill.victimKind === "player";
  if (rules.deathPct > 0 && rules.deathCurrencyId && victimPlayer && !(rules.deathPvpOnly && kill.pve)) {
    const link = await linkOf(guildId, kill.victim);
    const shown = link ? await prisma.currency.findFirst({ where: { id: rules.deathCurrencyId, guildId } }) : null;
    if (link && shown) {
      const real = await walletCurrency(prisma, shown);
      const w = await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId: real.id, discordId: link.discordId } } });
      const lose = w ? Math.floor((w.balance * rules.deathPct) / 100) : 0;
      if (lose > 0) {
        await prisma
          .$transaction((tx) => applyChange(tx, shown, link.discordId, -lose, "death_penalty", { note: kill.pve ? "died" : `killed by ${kill.killer}` }))
          .then(() => out.push(`${kill.victim} lost ${lose} ${shown.name}`))
          .catch(() => {});
      }
    }
  }
  const pvp = !kill.pve && (!kill.killerKind || kill.killerKind === "player") && victimPlayer && kill.killer.trim().toLowerCase() !== kill.victim.trim().toLowerCase();
  if (rules.killstreakOn && rules.killstreakCurrencyId && pvp) {
    const stat = await prisma.playerStat.findFirst({ where: { guildId, gamertag: { equals: kill.killer.trim(), mode: "insensitive" } } });
    const hit = stat ? parseMilestones(rules.killstreakMilestones, "kills").find((m) => m.at === stat.currentStreak) : undefined;
    const link = hit ? await linkOf(guildId, kill.killer) : null;
    const shown = link ? await prisma.currency.findFirst({ where: { id: rules.killstreakCurrencyId, guildId } }) : null;
    if (hit && link && shown) {
      await prisma
        .$transaction((tx) => applyChange(tx, shown, link.discordId, hit.amount, "killstreak", { note: `${hit.at} kill streak` }))
        .then(() => out.push(`${kill.killer} got ${hit.amount} ${shown.name} for a ${hit.at} kill streak`))
        .catch(() => {});
    }
  }
  return out;
}

// ─── Playtime pay and login streak ──────────────────────────────────────────────────────────────────────

export const PLAYTIME_TICK_MIN = 5;
/** A join older than this with no leave is treated as stale (missed leave line), so it stops counting. */
const STALE_MS = 24 * 3600_000;

const utcDay = (d: Date) => d.toISOString().slice(0, 10);
const prevDay = (day: string) => utcDay(new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000));

export interface PlaytimePaid {
  guildId: string;
  discordId: string;
  playtime: number;
  streakDay?: number;
  streakPaid?: number;
}

/**
 * Every PLAYTIME_TICK_MIN minutes: each linked player online on any of the Discord's servers gets
 * that many minutes. Pays playtime, and counts the login streak day once streakMinutes is reached.
 */
export async function playtimeTick(now = new Date()): Promise<PlaytimePaid[]> {
  const all = await prisma.economyRules.findMany({ where: { OR: [{ playtimeOn: true }, { streakOn: true }] } });
  const paid: PlaytimePaid[] = [];
  for (const rules of all) {
    const online = await prisma.playerPresence.findMany({ where: { online: true, lastSeen: { gt: new Date(now.getTime() - STALE_MS) }, server: { guildId: rules.guildId } }, select: { gamertag: true } });
    const tags = [...new Set(online.map((o) => o.gamertag.toLowerCase()))];
    if (!tags.length) continue;
    const links = await prisma.playerLink.findMany({ where: { guildId: rules.guildId, gamertag: { in: online.map((o) => o.gamertag), mode: "insensitive" } } });
    const players = [...new Set(links.filter((l) => tags.includes(l.gamertag.toLowerCase())).map((l) => l.discordId))];
    const playCur = rules.playtimeOn && rules.playtimeCurrencyId ? await prisma.currency.findFirst({ where: { id: rules.playtimeCurrencyId, guildId: rules.guildId } }) : null;
    const streakCur = rules.streakOn && rules.streakCurrencyId ? await prisma.currency.findFirst({ where: { id: rules.streakCurrencyId, guildId: rules.guildId } }) : null;
    const milestones = parseMilestones(rules.streakMilestones, "days");
    const today = utcDay(now);
    for (const discordId of players) {
      const t = await prisma.playtimeTally.findUnique({ where: { guildId_discordId: { guildId: rules.guildId, discordId } } });
      const before = t?.day === today ? t.dayMin : 0;
      const dayMin = before + PLAYTIME_TICK_MIN;
      let pending = (t?.pendingMin ?? 0) + PLAYTIME_TICK_MIN;
      const result: PlaytimePaid = { guildId: rules.guildId, discordId, playtime: 0 };
      if (playCur) {
        const times = Math.floor(pending / rules.playtimeMinutes);
        pending -= times * rules.playtimeMinutes;
        if (times > 0) {
          const amount = times * rules.playtimeAmount;
          await prisma.$transaction((tx) => applyChange(tx, playCur, discordId, amount, "playtime", { note: `${times * rules.playtimeMinutes} min played` })).then(
            () => (result.playtime = amount),
            () => {},
          );
        }
      } else pending = 0;
      let streak = t?.streak ?? 0;
      let lastStreakDay = t?.lastStreakDay ?? null;
      if (rules.streakOn && before < rules.streakMinutes && dayMin >= rules.streakMinutes && lastStreakDay !== today) {
        streak = lastStreakDay === prevDay(today) ? streak + 1 : 1;
        lastStreakDay = today;
        result.streakDay = streak;
        const hit = milestones.find((m) => m.at === streak);
        if (hit && streakCur) {
          await prisma.$transaction((tx) => applyChange(tx, streakCur, discordId, hit.amount, "streak", { note: `day ${streak} streak` })).then(
            () => (result.streakPaid = hit.amount),
            () => {},
          );
        }
      }
      const data = { pendingMin: pending, totalMin: (t?.totalMin ?? 0) + PLAYTIME_TICK_MIN, day: today, dayMin, streak, bestStreak: Math.max(t?.bestStreak ?? 0, streak), lastStreakDay };
      await prisma.playtimeTally.upsert({ where: { guildId_discordId: { guildId: rules.guildId, discordId } }, create: { guildId: rules.guildId, discordId, ...data }, update: data });
      if (result.playtime || result.streakDay) paid.push(result);
    }
  }
  return paid;
}

/** A player's playtime and streak, for /menu. */
export async function myPlaytime(guildId: string, discordId: string, now = new Date()) {
  const [rules, t] = await Promise.all([getEconomyRules(guildId), prisma.playtimeTally.findUnique({ where: { guildId_discordId: { guildId, discordId } } })]);
  const today = utcDay(now);
  // A streak is still alive if the last counted day is today or yesterday.
  const alive = !!t?.lastStreakDay && (t.lastStreakDay === today || t.lastStreakDay === prevDay(today));
  return {
    rules,
    totalMin: t?.totalMin ?? 0,
    todayMin: t?.day === today ? t.dayMin : 0,
    streak: alive ? (t?.streak ?? 0) : 0,
    bestStreak: t?.bestStreak ?? 0,
    countedToday: t?.lastStreakDay === today,
  };
}
