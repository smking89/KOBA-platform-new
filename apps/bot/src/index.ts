import { Client, Events, GatewayIntentBits, REST, Routes } from "discord.js";
import { PLAYTIME_TICK_MIN, playtimeTick, prisma, processDeliveryQueue } from "@kobabot/core";
import { commandData, devCommandData, handleAutocomplete, handleCommand } from "./commands";
import { syncIcons } from "./icons";
import { startJobLoop } from "./jobs";
import { handleClaimSelect, handleLinkSubmit, handlePlayerButton, handleTopSelect } from "./panels/player";
import { handleGamesButton, handleGamesModal, handleGamesSelect, handleGamesUserSelect, startDuelExpiry } from "./panels/games";
import { startHandExpiry } from "./panels/casino";
import { handleArcadeButton, handleArcadeModal, handleArcadeSelect, startArcadeLoop } from "./panels/arcade";
import { startKillfeed } from "./killfeed";
import { startLiveEvents } from "./live-events";
import { startServerSensor } from "./server-sensor";
import { startTravel } from "./travel";
import { startIdentity } from "./identity";
import { handleIdentityButton } from "./panels/identity";
import { startBuilders } from "./builders";
import { startEvents } from "./events";
import { startAutomations } from "./automations";
import { startServerControls } from "./server-controls";
import { startModeration } from "./moderation";
import { handleSetupButton, handleSetupSelect } from "./panels/setup";
import { handleShiftButton, handleShiftModal } from "./panels/shift";
import { startStaffLoop } from "./staff-loop";
import { setStaffVoice } from "@kobabot/core";
import { handleStaffButton, handleStaffModal, handleStaffSelect, handleStaffUserSelect } from "./panels/staff";
import { buildShopPanel, handleBuy, handleBuyCancel, handleBuyConfirm, handleShopSelect } from "./panels/shop";
import { closeAll, sendCommand } from "./rcon/manager";
import { ensureGuild } from "./ui";
import { handleLfgButton, handleLfgModal, startLfgExpiry } from "./panels/lfg";
import { handleBountyButton, handleBountyModal, handleRivalButton, startRewardsLoop } from "./panels/rewards";
import { handleGiveawayButton, handlePollButton, handleRoleMenuButton, startCommunityLoop } from "./panels/community";
import { handleNukeButton, handleNukeModal } from "./panels/nuke";
import { handleTicketButton, handleTicketModal, handleTicketSelect } from "./panels/tickets";
import { handlePassButton } from "./panels/pass";
import { handleNetworkButton, handleNetworkModal } from "./panels/network";
import { handlePartnerButton, handlePartnerModal, startBusinessLoop } from "./panels/business";
import { setCommandIds } from "./command-ids";
import { handleHubButton, handleHubRoleSelect, handleHubSelect } from "./panels/hub";
import { blockedByFeature } from "./feature-gate";
import { handleMenuButton, handleMenuModal, handleMenuSelect, handleMenuUserSelect } from "./panels/menu-actions";
import { startFaq, startStatChannels } from "./channel-tools";
import { handleVipButton, handleVipSelect, startVipLoop } from "./panels/vip";
import { handleKillRaceButton, handleMintedVoteButton, startEconomyLoops } from "./economy-loops";
import { handleTeamButton, handleTeamUserSelect } from "./team-travel";
import { handlePlatformSelect, handleVerifyButton, handleVerifyModal, startOnboarding } from "./onboarding";

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
if (!token || !clientId) throw new Error("Set DISCORD_TOKEN and DISCORD_CLIENT_ID in .env");

/**
 * Welcome/leave messages, auto roles, captcha kicks and time roles need the Server Members
 * intent, which is switched on in the Discord Developer Portal (Bot → Privileged Gateway
 * Intents). Asking for it when it's off stops the bot from logging in, so check first.
 */
async function appFlags(): Promise<number> {
  try {
    const res = await fetch("https://discord.com/api/v10/applications/@me", { headers: { Authorization: `Bot ${token}` }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return 0;
    return Number(((await res.json()) as { flags?: number }).flags ?? 0);
  } catch {
    return 0;
  }
}
const flags = await appFlags();
const membersIntent = (flags & ((1 << 14) | (1 << 15))) !== 0; // GATEWAY_GUILD_MEMBERS or _LIMITED
// FAQ auto-replies read chat, which needs the Message Content intent (same portal page).
const contentIntent = (flags & ((1 << 18) | (1 << 19))) !== 0; // GATEWAY_MESSAGE_CONTENT or _LIMITED
if (!contentIntent) console.warn("[faq] Message Content intent is off in the Discord Developer Portal: FAQ auto-replies are paused until it's on.");
if (!membersIntent) console.warn("[onboarding] Server Members intent is off in the Discord Developer Portal: welcome, leave, auto roles, captcha kicks and time roles are paused until it's on.");
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildInvites,
    ...(membersIntent ? [GatewayIntentBits.GuildMembers] : []),
    ...(contentIntent ? [GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] : []),
  ],
});

client.once(Events.ClientReady, async (c) => {
  console.log(`KOBAbot online as ${c.user.tag} in ${c.guilds.cache.size} servers`);
  await registerCommands(c);
  await syncIcons(c);
  for (const g of c.guilds.cache.values()) await ensureGuild(g);
  // Servers the bot was removed from while it was offline: their game servers leave the KOBA app's list.
  await prisma.guild
    .updateMany({ where: { id: { notIn: [...c.guilds.cache.keys()] }, botLeftAt: null }, data: { botLeftAt: new Date() } })
    .catch((err) => console.error("mark left guilds:", err));
  startDeliveryLoop();
  startPlaytimeLoop();
  startEconomyLoops(client);
  startVipLoop(client);
  startStatChannels(client);
  if (contentIntent) startFaq(client);
  startPanelRefresh();
  startJobLoop(c);
  startDuelExpiry(c);
  startHandExpiry(c);
  startArcadeLoop(c);
  startKillfeed(c);
  startTravel(c);
  startIdentity(c);
  startBuilders();
  startEvents();
  startAutomations();
  startServerControls();
  startModeration(c);
  startLiveEvents();
  startServerSensor();
  startStaffLoop(c);
  startLfgExpiry(c);
  startCommunityLoop(c);
  startRewardsLoop(c);
  startBusinessLoop(c);
  startOnboarding(c, membersIntent);
});

// Staff clock-in counts a Discord voice channel as being present.
client.on(Events.VoiceStateUpdate, (before, after) => {
  if (before.channelId === after.channelId) return;
  void setStaffVoice(after.guild.id, after.id, after.channelId).catch((err) => console.error("staff voice:", err));
});

client.on(Events.GuildCreate, (g) => {
  void ensureGuild(g);
  if (g.id !== process.env.DEV_GUILD_ID?.trim()) void clearGuildCommands(g.client.application.id, g.id, g.name);
});

// KOBAbot was removed from a Discord server (kicked, or the server was deleted): hide its game servers from the
// KOBA app's server list. Its settings stay, so adding the bot back brings everything back.
client.on(Events.GuildDelete, (g) => {
  if (!g.available) return; // a Discord outage, not a removal
  void prisma.guild.updateMany({ where: { id: g.id }, data: { botLeftAt: new Date() } }).catch((err) => console.error("guild left:", err));
});

const rest = new REST().setToken(token);

// Registers KOBAbot's slash commands with Discord. The app id comes from the
// token itself, so a DISCORD_CLIENT_ID that points at a different Discord app
// can't make registration fail silently. Global commands show in every server
// the bot is in. Old server-only commands (from an earlier version of this bot
// on the same Discord app) are cleared, so only the current list shows.
async function registerCommands(c: Client<true>) {
  const appId = c.application.id;
  if (appId !== clientId) {
    console.warn(
      `[commands] DISCORD_CLIENT_ID in .env (${clientId}) is not this bot's app id (${appId}). ` +
        `Set DISCORD_CLIENT_ID=${appId} so dashboard sign-in and the invite link use the same app.`,
    );
  }
  try {
    const saved = (await rest.put(Routes.applicationCommands(appId), { body: commandData })) as { id: string; name: string }[];
    setCommandIds(saved);
    console.log(`[commands] registered ${saved.length} slash commands: ${saved.map((x) => "/" + x.name).join(" ")}`);
  } catch (err) {
    console.error("[commands] could not register slash commands:", err);
  }
  // KOBA developer commands (/admin) live only in the KOBA dev server, so no other server sees them.
  const devGuildId = process.env.DEV_GUILD_ID?.trim();
  for (const g of c.guilds.cache.values()) {
    if (g.id === devGuildId) continue;
    await clearGuildCommands(appId, g.id, g.name);
  }
  if (!devGuildId) return void console.log("[commands] DEV_GUILD_ID is not set, so the KOBA developer /admin command is not registered.");
  try {
    const dev = (await rest.put(Routes.applicationGuildCommands(appId, devGuildId), { body: devCommandData })) as { name: string }[];
    console.log(`[commands] registered ${dev.length} KOBA developer commands in the dev server: ${dev.map((x) => "/" + x.name).join(" ")}`);
  } catch (err) {
    console.error("[commands] could not register the KOBA developer commands in DEV_GUILD_ID:", err);
  }
}

async function clearGuildCommands(appId: string, guildId: string, guildName: string) {
  try {
    const old = (await rest.get(Routes.applicationGuildCommands(appId, guildId))) as { name: string }[];
    if (old.length === 0) return;
    await rest.put(Routes.applicationGuildCommands(appId, guildId), { body: [] });
    console.log(`[commands] removed ${old.length} old server-only commands in ${guildName}: ${old.map((x) => "/" + x.name).join(" ")}`);
  } catch (err) {
    console.error(`[commands] could not check old commands in ${guildName}:`, err);
  }
}

client.on(Events.InteractionCreate, async (i) => {
  // Team summon Accept / Decline arrive by DM, outside any server.
  if (!i.inGuild() && i.isButton() && i.customId.startsWith("kb:tt:")) return handleTeamButton(i, i.customId.split(":").slice(1));
  if (!i.inGuild() || !i.guild) return;
  await ensureGuild(i.guild);
  if (await blockedByFeature(i).catch((err) => (console.error("feature gate:", err), false))) return;

  if (i.isChatInputCommand()) return handleCommand(i);
  if (i.isAutocomplete()) return handleAutocomplete(i);

  if (!("customId" in i) || !i.customId.startsWith("kb:")) return;
  const parts = i.customId.split(":").slice(1);

  if (i.isButton()) {
    if (parts[0] === "p") return handlePlayerButton(i, parts);
    if (parts[0] === "idv") return handleIdentityButton(i, parts);
    if (parts[0] === "tt") return handleTeamButton(i, parts);
    if (parts[0] === "mv") return handleMintedVoteButton(i, parts);
    if (parts[0] === "kr") return handleKillRaceButton(i, parts);
    if (parts[0] === "vip") return handleVipButton(i, parts);
    if (parts[0] === "buy") return handleBuy(i, parts);
    if (parts[0] === "buyok") return handleBuyConfirm(i, parts, i.guild);
    if (parts[0] === "buyno") return handleBuyCancel(i, parts);
    if (parts[0] === "st") return handleStaffButton(i, parts);
    if (parts[0] === "sh") return handleShiftButton(i, parts);
    if (parts[0] === "su") return handleSetupButton(i, parts);
    if (parts[0] === "g") return handleGamesButton(i, parts);
    if (parts[0] === "a") return handleArcadeButton(i, parts);
    if (parts[0] === "lfg") return handleLfgButton(i, parts);
    if (parts[0] === "tk") return handleTicketButton(i, parts);
    if (parts[0] === "nk") return handleNukeButton(i, parts);
    if (parts[0] === "gw") return handleGiveawayButton(i, parts);
    if (parts[0] === "pl") return handlePollButton(i, parts);
    if (parts[0] === "rm") return handleRoleMenuButton(i, parts);
    if (parts[0] === "bt") return handleBountyButton(i, parts);
    if (parts[0] === "rv") return handleRivalButton(i, parts);
    if (parts[0] === "bp") return handlePassButton(i, parts);
    if (parts[0] === "pt") return handlePartnerButton(i, parts);
    if (parts[0] === "nw") return handleNetworkButton(i, parts);
    if (parts[0] === "hub") return handleHubButton(i, parts);
    if (parts[0] === "vf") return handleVerifyButton(i, parts);
    if (parts[0] === "mn") return handleMenuButton(i, parts);
  }
  if (i.isUserSelectMenu() && parts[0] === "mn") return handleMenuUserSelect(i, parts);
  if (i.isUserSelectMenu() && parts[0] === "tt") return handleTeamUserSelect(i, parts);
  if (i.isRoleSelectMenu() && parts[0] === "hub") return handleHubRoleSelect(i, parts);
  if (i.isUserSelectMenu() && parts[0] === "st") return handleStaffUserSelect(i, parts);
  if (i.isUserSelectMenu() && parts[0] === "g") return handleGamesUserSelect(i);
  if (i.isStringSelectMenu()) {
    if (parts[0] === "shop") return handleShopSelect(i, parts);
    if (parts[0] === "claim") return handleClaimSelect(i);
    if (parts[0] === "top") return handleTopSelect(i);
    if (parts[0] === "st") return handleStaffSelect(i, parts);
    if (parts[0] === "su") return handleSetupSelect(i);
    if (parts[0] === "g") return handleGamesSelect(i, parts);
    if (parts[0] === "a") return handleArcadeSelect(i, parts);
    if (parts[0] === "tk") return handleTicketSelect(i);
    if (parts[0] === "hub") return handleHubSelect(i, parts);
    if (parts[0] === "mn") return handleMenuSelect(i, parts);
    if (parts[0] === "vf" && parts[1] === "plat") return handlePlatformSelect(i);
    if (parts[0] === "vip") return handleVipSelect(i);
  }
  if (i.isModalSubmit()) {
    if (parts[0] === "link") return handleLinkSubmit(i);
    if (parts[0] === "st") return handleStaffModal(i, parts);
    if (parts[0] === "sh") return handleShiftModal(i, parts);
    if (parts[0] === "g") return handleGamesModal(i, parts);
    if (parts[0] === "a") return handleArcadeModal(i, parts);
    if (parts[0] === "lfg") return handleLfgModal(i, parts);
    if (parts[0] === "tk") return handleTicketModal(i, parts);
    if (parts[0] === "nk") return handleNukeModal(i, parts);
    if (parts[0] === "bt") return handleBountyModal(i);
    if (parts[0] === "pt") return handlePartnerModal(i);
    if (parts[0] === "nw") return handleNetworkModal(i, parts);
    if (parts[0] === "vf") return handleVerifyModal(i);
    if (parts[0] === "mn") return handleMenuModal(i, parts);
  }
});

/** Sends queued purchases to game servers every 10 seconds. */
function startDeliveryLoop() {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const results = await processDeliveryQueue(async (serverId, cmd) => {
        await sendCommand(serverId, cmd);
      });
      for (const r of results.filter((x) => !x.ok)) console.warn(`Delivery ${r.id} failed: ${r.error}`);
    } catch (e) {
      console.error("Delivery loop error", e);
    } finally {
      running = false;
    }
  }, 10_000);
}

/** Playtime pay and login streak days, every PLAYTIME_TICK_MIN minutes (core/src/economy-rules.ts). */
function startPlaytimeLoop() {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const paid = await playtimeTick();
      if (paid.length) console.log(`[playtime] paid ${paid.length} players`);
    } catch (e) {
      console.error("Playtime loop error", e);
    } finally {
      running = false;
    }
  }, PLAYTIME_TICK_MIN * 60_000);
}

/** Keeps posted shop panels in sync with dashboard edits (new categories, names). */
function startPanelRefresh() {
  setInterval(async () => {
    const shops = await prisma.shop.findMany({
      where: { panelMessageId: { not: null }, updatedAt: { gt: new Date(Date.now() - 70_000) } },
    });
    for (const shop of shops) {
      try {
        const channel = await client.channels.fetch(shop.panelChannelId!);
        if (!channel?.isTextBased()) continue;
        const msg = await channel.messages.fetch(shop.panelMessageId!);
        await msg.edit(await buildShopPanel(shop.id));
      } catch {
        // Panel was deleted; forget it.
        await prisma.shop.update({ where: { id: shop.id }, data: { panelMessageId: null, panelChannelId: null } });
      }
    }
  }, 60_000);
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    closeAll();
    await client.destroy();
    await prisma.$disconnect();
    process.exit(0);
  });
}

await client.login(token);
