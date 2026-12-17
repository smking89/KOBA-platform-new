import { emitEvent } from "./developer";
import type { Currency } from "@prisma/client";
import { prisma, type Tx } from "./db";
import { applyChange, getOrCreateWallet, isCurrencyActive, walletIdOf } from "./economy";
import { applyPveXp, applyRankedKill, rankCard, rankKey } from "./ranking";
import { safeInGameName } from "./ingame";
import { DEFAULT_PVE_TEMPLATE, DEFAULT_PVP_TEMPLATE, NPC_PATTERN, renderKillTemplate, safeText, type KillLine } from "./killfeed-template";

export * from "./killfeed-template";

// ---------- recording a kill ----------

const kd = (k: number, d: number) => (d === 0 ? k : k / d).toFixed(2);
const num = (n: number) => n.toLocaleString("en-US");

async function bumpStats(tx: Tx, guildId: string, gamertag: string, data: Parameters<typeof prisma.playerStat.update>[0]["data"]) {
  await tx.playerStat.upsert({ where: { guildId_gamertag: { guildId, gamertag } }, create: { guildId, gamertag }, update: {} });
  return tx.playerStat.update({ where: { guildId_gamertag: { guildId, gamertag } }, data });
}

function statValues(prefix: "Killer" | "Victim", s: { kills: number; deaths: number; pvpKills: number; pvpDeaths: number; pveKills: number; pveDeaths: number; currentStreak: number; bestStreak: number } | null) {
  const z = s ?? { kills: 0, deaths: 0, pvpKills: 0, pvpDeaths: 0, pveKills: 0, pveDeaths: 0, currentStreak: 0, bestStreak: 0 };
  return {
    [`${prefix}Kills`]: num(z.kills),
    [`${prefix}Deaths`]: num(z.deaths),
    [`${prefix}KD`]: kd(z.kills, z.deaths),
    [`${prefix}CurrentStreak`]: String(z.currentStreak),
    [`${prefix}Streak`]: String(z.currentStreak),
    [`${prefix}BestStreak`]: String(z.bestStreak),
    [`${prefix}PvPKills`]: num(z.pvpKills),
    [`${prefix}PvPDeaths`]: num(z.pvpDeaths),
    [`${prefix}PvPKD`]: kd(z.pvpKills, z.pvpDeaths),
    [`${prefix}PvEKills`]: num(z.pveKills),
    [`${prefix}PvEDeaths`]: num(z.pveDeaths),
    [`${prefix}PvEKD`]: kd(z.pveKills, z.pveDeaths),
  };
}

/**
 * Where one kill is posted. A PvE kill goes only to the PvE channel when there is one. Otherwise the
 * kill goes to the all-servers feed and to the server's own feed, once each.
 */
export function killfeedChannels(settings: { channelId: string | null; pveChannelId?: string | null }, serverChannelId: string | null, pve: boolean): string[] {
  if (pve && settings.pveChannelId) return [settings.pveChannelId];
  return [...new Set([settings.channelId, serverChannelId].filter((c): c is string => !!c))];
}

export interface RecordedKill {
  event: { id: string; pve: boolean; stolen: number };
  /** The message to post, or null when this kill isn't shown (feed off, or NPC kills hidden). */
  message: string | null;
  channelId: string | null;
  /** Every channel this kill goes to: the all-servers feed, the server's own feed, or the PvE feed. */
  channelIds: string[];
  /** The in-game killfeed line (styled text allowed), or null when that is off. */
  inGame: string | null;
}

/**
 * Records one kill: updates both players' totals and streaks, moves money if the owner turned
 * that on, and builds the killfeed message. Totals are updated first so the message shows them
 * after this kill. Money only moves between linked players, and never more than the victim has.
 */
/**
 * Stats rows that RCE's raw names made before names were read properly: scientists saved as a number
 * ("1449205855") and traps or vehicles as "something (entity)". They are not players. Returns how many
 * rows were removed.
 */
export async function removeNonPlayerStats(guildId?: string): Promise<number> {
  const rows = await prisma.playerStat.findMany({ where: { ...(guildId ? { guildId } : {}), OR: [{ gamertag: { endsWith: "(entity)" } }, { gamertag: { startsWith: "0" } }, ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => ({ gamertag: { startsWith: d } }))] }, select: { id: true, gamertag: true } });
  const bogus = (name: string) => /^\d{3,}$/.test(name) || /\(entity\)$/i.test(name);
  const ids = rows.filter((r) => bogus(r.gamertag)).map((r) => r.id);
  let n = ids.length ? (await prisma.playerStat.deleteMany({ where: { id: { in: ids } } })).count : 0;
  // KOBA Score rows are shared by every server, so only the global clean-up touches them.
  if (!guildId) {
    const ranked = await prisma.rankedPlayer.findMany({ where: { OR: [{ key: { endsWith: "(entity)" } }, ...["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => ({ key: { startsWith: d } }))] }, select: { id: true, key: true } });
    const rIds = ranked.filter((r) => bogus(r.key)).map((r) => r.id);
    if (rIds.length) n += (await prisma.rankedPlayer.deleteMany({ where: { id: { in: rIds } } })).count;
  }
  return n;
}

export async function recordKill(opts: { guildId: string; serverId: string; kill: KillLine; now?: Date; pick?: (n: number) => number }): Promise<RecordedKill> {
  const r = await recordKillInner(opts);
  const { kill } = opts;
  await emitEvent(opts.guildId, "kill", { serverId: opts.serverId, killer: kill.killer, victim: kill.victim, weapon: kill.weapon ?? null, distance: kill.distance ?? null, pvp: !r.event.pve, x: kill.pos?.x ?? null, z: kill.pos?.z ?? null });
  return r;
}

async function recordKillInner(opts: { guildId: string; serverId: string; kill: KillLine; now?: Date; pick?: (n: number) => number }): Promise<RecordedKill> {
  const { guildId, serverId, kill } = opts;
  const now = opts.now ?? new Date();
  const [settings, server] = await Promise.all([
    prisma.killfeedSetting.findUnique({ where: { guildId } }),
    prisma.gameServer.findUnique({ where: { id: serverId }, select: { name: true, ranked: true, killfeedChannelId: true } }),
  ]);

  return prisma.$transaction(async (tx) => {
    // Scientists, animals, traps, turrets and falls aren't players: no stats, XP or money for them.
    const killerIsNpc = kill.killerKind ? kill.killerKind !== "player" : NPC_PATTERN.test(kill.killer);
    const victimIsNpc = kill.victimKind ? kill.victimKind !== "player" : NPC_PATTERN.test(kill.victim);
    const suicide = kill.killer === kill.victim;

    let killerStat = null;
    let victimStat = null;
    if (!killerIsNpc && !suicide) {
      killerStat = await bumpStats(
        tx,
        guildId,
        kill.killer,
        kill.pve
          ? { kills: { increment: 1 }, pveKills: { increment: 1 } }
          : { kills: { increment: 1 }, pvpKills: { increment: 1 }, currentStreak: { increment: 1 } },
      );
      if (!kill.pve && killerStat.currentStreak > killerStat.bestStreak) {
        killerStat = await tx.playerStat.update({ where: { id: killerStat.id }, data: { bestStreak: killerStat.currentStreak } });
      }
    }
    if (!victimIsNpc) {
      victimStat = await bumpStats(
        tx,
        guildId,
        kill.victim,
        kill.pve || suicide
          ? { deaths: { increment: 1 }, pveDeaths: { increment: kill.pve ? 1 : 0 }, currentStreak: 0 }
          : { deaths: { increment: 1 }, pvpDeaths: { increment: 1 }, currentStreak: 0 },
      );
    }

    // KOBA Score and XP: ranked PvP kills move the score; PvE gives XP only.
    let ranked = null;
    if (!kill.pve && !suicide && !killerIsNpc && !victimIsNpc) {
      ranked = await applyRankedKill(tx, { guildId, killer: kill.killer, victim: kill.victim, ranked: server?.ranked ?? false, now });
    } else if (kill.pve && !killerIsNpc && !suicide) {
      await applyPveXp(tx, kill.killer);
    }

    // Money: only between linked players, PvP only.
    const [killerLink, victimLink] = await Promise.all([
      tx.playerLink.findUnique({ where: { guildId_gamertag: { guildId, gamertag: kill.killer } } }),
      tx.playerLink.findUnique({ where: { guildId_gamertag: { guildId, gamertag: kill.victim } } }),
    ]);
    let stolen = 0;
    let stealCurrency: Currency | null = null;
    const pvpLinked = !kill.pve && !suicide && killerLink && victimLink;
    if (settings && pvpLinked && settings.stealPct > 0 && settings.stealCurrencyId) {
      stealCurrency = await tx.currency.findFirst({ where: { id: settings.stealCurrencyId, guildId } });
      if (stealCurrency && isCurrencyActive(stealCurrency, now)) {
        const vw = await getOrCreateWallet(tx, stealCurrency, victimLink.discordId);
        stolen = Math.floor((vw.balance * Math.min(50, settings.stealPct)) / 100);
        if (stealCurrency.maxBalance != null) {
          const kw = await getOrCreateWallet(tx, stealCurrency, killerLink.discordId);
          stolen = Math.max(0, Math.min(stolen, stealCurrency.maxBalance - kw.balance));
        }
        if (stolen > 0) {
          await applyChange(tx, stealCurrency, victimLink.discordId, -stolen, "kill_lost", { note: `killed by ${kill.killer}` });
          await applyChange(tx, stealCurrency, killerLink.discordId, stolen, "kill_stolen", { note: `killed ${kill.victim}` });
        }
      }
    }
    if (settings && pvpLinked && settings.killReward > 0 && settings.rewardCurrencyId) {
      const cur = await tx.currency.findFirst({ where: { id: settings.rewardCurrencyId, guildId } });
      if (cur && isCurrencyActive(cur, now)) {
        const kw = await getOrCreateWallet(tx, cur, killerLink.discordId);
        const pay = cur.maxBalance == null ? settings.killReward : Math.max(0, Math.min(settings.killReward, cur.maxBalance - kw.balance));
        if (pay > 0) await applyChange(tx, cur, killerLink.discordId, pay, "kill_reward", { note: `killed ${kill.victim}` });
      }
    }

    const event = await tx.killEvent.create({
      data: { guildId, serverId, killer: kill.killer, victim: kill.victim, weapon: kill.weapon, weaponRaw: kill.weaponRaw ?? null, killerKind: kill.killerKind ?? null, victimKind: kill.victimKind ?? null, raw: kill.raw?.slice(0, 300) ?? null, distance: kill.distance, pve: kill.pve, stolen, x: kill.pos?.x ?? null, z: kill.pos?.z ?? null, createdAt: now },
      select: { id: true, pve: true, stolen: true },
    });

    const inGameSet = await tx.inGameSetting.findUnique({ where: { guildId } });
    const channelIds = settings?.enabled && (!kill.pve || settings.showNpc) ? killfeedChannels(settings, server?.killfeedChannelId ?? null, kill.pve) : [];
    const showDiscord = !!settings && channelIds.length > 0;
    const showInGame = !!inGameSet?.killfeedInGame && !kill.pve;
    if (!showDiscord && !showInGame) return { event, message: null, channelId: null, channelIds: [], inGame: null };

    // Wallets, for {KillerWallet} and {KillerWallet:Scrap}.
    const currencies = await tx.currency.findMany({ where: { guildId, archived: false } });
    const walletsOf = async (discordId: string | undefined) => {
      const out: Record<string, string> = {};
      if (!discordId) return out;
      const ws = await tx.wallet.findMany({ where: { discordId, currencyId: { in: currencies.map(walletIdOf) } } });
      for (const c of currencies) out[c.name.toLowerCase()] = num(ws.find((w) => w.currencyId === walletIdOf(c))?.balance ?? 0);
      return out;
    };
    const killerWallets = await walletsOf(killerLink?.discordId);
    const victimWallets = await walletsOf(victimLink?.discordId);
    const mainCur = stealCurrency ?? currencies.find((c) => c.id === settings?.stealCurrencyId) ?? currencies[0] ?? null;
    const mainKey = mainCur?.name.toLowerCase() ?? "";

    const values: Record<string, string> = {
      KillerPlayerName: kill.killer,
      VictimPlayerName: kill.victim,
      Weapon: kill.weapon ?? "Unknown",
      Distance: kill.distance != null ? `${kill.distance}m` : "Mystery Box",
      Stolen: num(stolen),
      Currency: mainCur?.name ?? "",
      KillerWallet: killerWallets[mainKey] ?? "0",
      VictimWallet: victimWallets[mainKey] ?? "0",
      ...statValues("Killer", killerStat),
      ...statValues("Victim", victimStat),
      ServerName: server?.name ?? "",
      Time: `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`,
      ...(await rankValues(tx, "Killer", kill.killer, ranked?.killer)),
      ...(await rankValues(tx, "Victim", kill.victim, ranked?.victim)),
      // Filled in by systems still being built (battle pass, clans, rivals, bounties, wipes).
      // Until then they read as empty or zero rather than showing the raw placeholder.
      KillerBattlePassTier: "0", VictimBattlePassTier: "0",
      KillerClanName: "", VictimClanName: "", KillerClanTag: "", VictimClanTag: "", KillerClanRank: "", VictimClanRank: "",
      KillerRivalOf: "", RivalryScore: "", Bounty: "", BountyClaimed: "", WipeDay: "",
    };
    const flags = {
      PvE: kill.pve,
      Distance: kill.distance != null,
      Stolen: stolen > 0,
      Streak: (killerStat?.currentStreak ?? 0) >= 3,
      Weapon: !!kill.weapon,
      Clan: false,
      VictimClan: false,
      Rival: false,
      Bounty: false,
    };

    const pick = opts.pick ?? ((n: number) => Math.floor(Math.random() * n));
    // Text from players and owners: escaped for Discord, stripped of tags for the game.
    const TEXT_KEYS = ["KillerPlayerName", "VictimPlayerName", "Weapon", "Currency", "ServerName"];
    const escape = (fn: (v: string) => string) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, TEXT_KEYS.includes(k) ? fn(v) : v]));

    let message: string | null = null;
    if (showDiscord && settings) {
      // A PvE template replaces the stock message for PvE kills (as on Helios); otherwise a random PvP one.
      const pool = kill.pve ? [settings.pveTemplate || DEFAULT_PVE_TEMPLATE] : settings.pvpTemplates.length ? settings.pvpTemplates : [DEFAULT_PVP_TEMPLATE];
      const template = pool[Math.min(pool.length - 1, pick(pool.length))] ?? DEFAULT_PVP_TEMPLATE;
      message = renderKillTemplate(template, { values: escape(safeText), killerWallets, victimWallets, flags }, pick);
    }
    const inGame = showInGame && inGameSet ? renderKillTemplate(inGameSet.killfeedTemplate, { values: escape(safeInGameName), killerWallets, victimWallets, flags }, pick) : null;
    return { event, message, channelId: showDiscord ? (channelIds[0] ?? null) : null, channelIds: showDiscord ? channelIds : [], inGame };
  });
}

async function rankValues(tx: Tx, prefix: "Killer" | "Victim", gamertag: string, known?: Parameters<typeof rankCard>[0]) {
  const p = known ?? (await tx.rankedPlayer.findUnique({ where: { key: rankKey(gamertag) } }));
  const c = rankCard(p);
  return {
    [`${prefix}KobaScore`]: num(c.score),
    [`${prefix}XP`]: num(c.xp),
    [`${prefix}Level`]: String(c.level),
    [`${prefix}Prestige`]: String(c.prestige),
    [`${prefix}Badge`]: c.tier.label,
  };
}
