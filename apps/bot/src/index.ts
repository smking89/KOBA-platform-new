import { Client, Events, GatewayIntentBits, REST, Routes } from "discord.js";
import { prisma, processDeliveryQueue } from "@kobabot/core";
import { commandData, handleAutocomplete, handleCommand } from "./commands";
import { handleClaimSelect, handleLinkSubmit, handlePlayerButton } from "./panels/player";
import { buildShopPanel, handleBuy, handleBuyCancel, handleBuyConfirm, handleShopSelect } from "./panels/shop";
import { closeAll, sendCommand } from "./rcon/manager";
import { ensureGuild } from "./ui";

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
if (!token || !clientId) throw new Error("Set DISCORD_TOKEN and DISCORD_CLIENT_ID in .env");

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async (c) => {
  console.log(`KOBAbot online as ${c.user.tag} in ${c.guilds.cache.size} servers`);
  await new REST().setToken(token).put(Routes.applicationCommands(clientId), { body: commandData });
  for (const g of c.guilds.cache.values()) await ensureGuild(g);
  startDeliveryLoop();
  startPanelRefresh();
});

client.on(Events.GuildCreate, (g) => void ensureGuild(g));

client.on(Events.InteractionCreate, async (i) => {
  if (!i.inGuild() || !i.guild) return;
  await ensureGuild(i.guild);

  if (i.isChatInputCommand()) return handleCommand(i);
  if (i.isAutocomplete()) return handleAutocomplete(i);

  if (!("customId" in i) || !i.customId.startsWith("kb:")) return;
  const parts = i.customId.split(":").slice(1);

  if (i.isButton()) {
    if (parts[0] === "p") return handlePlayerButton(i, parts);
    if (parts[0] === "buy") return handleBuy(i, parts);
    if (parts[0] === "buyok") return handleBuyConfirm(i, parts, i.guild);
    if (parts[0] === "buyno") return handleBuyCancel(i, parts);
  }
  if (i.isStringSelectMenu()) {
    if (parts[0] === "shop") return handleShopSelect(i, parts);
    if (parts[0] === "claim") return handleClaimSelect(i);
  }
  if (i.isModalSubmit() && parts[0] === "link") return handleLinkSubmit(i);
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
