import { buildVipPanel } from "./panels/vip";
import {
  ActionRowBuilder,
  ApplicationIntegrationType,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type AutocompleteInteraction,
  type ButtonBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import { UserError, adminAdjust, isDevStaff, issueStrike, prisma, strikeLabel, wipeViews } from "@kobabot/core";
import { buildPlayerPanel, giveLinkRole, linkGamertag, linkModal, linkedReply, shopPicker } from "./panels/player";
import { linkFromIdentity } from "./panels/identity";
import { buildShopPanel } from "./panels/shop";
import { buildSetupPanel } from "./panels/setup";
import { buildStaffPanel } from "./panels/staff";
import { buildGamesPanel } from "./panels/games";
import { buildLfgPanel } from "./panels/lfg";
import { buildTicketPanel, ticketCommand } from "./panels/tickets";
import { nukeCommand } from "./panels/nuke";
import { bioCommand } from "./panels/bio";
import { licenseCommand, partnerCommand } from "./panels/business";
import { networkCommand } from "./panels/network";
import { buildBountyBoard, voucherCommand } from "./panels/rewards";
import { giveawayCommand, pollCommand, postRoleMenu } from "./panels/community";
import { CONFIG_PAGES, ownerHubView, playerHubCommand } from "./panels/hub";
import { linkedGamertag, rankEmbed } from "./panels/menu-actions";
import { buildPlatformPanel, buildVerifyPanel } from "./onboarding";
import { PRIVATE, audit, dashboardUrl, embed, formatAmount, isStaff, linkButton, memberRoleIds, replyError } from "./ui";

/**
 * One panel per role (koba's pick, 2026-12-16), so there are only a few commands to remember:
 *   Players: /menu (the player panel) plus the shortcuts /shop /play /link
 *   Staff:   /staff (hidden from players)
 *   Owners:  /server (owner panel, posting panels, settings) and /nuke (hidden from players)
 *   KOBA developers: /admin, registered only in the KOBA dev server (DEV_GUILD_ID) and checked
 *   against STAFF_USER_IDS, so no server owner or player ever sees it.
 * Staff and admin commands default to Manage Server, so Discord hides them from players. Staff
 * roles without it get /staff in Server Settings > Integrations > KOBAbot.
 */

const ADMIN = PermissionFlagsBits.ManageGuild;


const currencyOpt = (o: import("discord.js").SlashCommandStringOption) => o.setName("currency").setDescription("Which currency").setRequired(true).setAutocomplete(true);
const shopOpt = (o: import("discord.js").SlashCommandStringOption) => o.setName("shop").setDescription("Which shop").setRequired(true).setAutocomplete(true);

export const commandData = [
  // ── Players: one menu plus three shortcuts ──
  new SlashCommandBuilder().setName("menu").setDescription("Your player menu: shop, games, wallet, rewards, LFG, support and everything else"),
  new SlashCommandBuilder().setName("shop").setDescription("Open the shops"),
  new SlashCommandBuilder().setName("play").setDescription("Open the Games panel: every solo and multiplayer game"),
  new SlashCommandBuilder()
    .setName("link")
    .setDescription("Link your console gamertag")
    .addStringOption((o) => o.setName("gamertag").setDescription("Your Xbox or PlayStation name (empty = open a form)").setMaxLength(32)),

  // ── Staff ──
  new SlashCommandBuilder()
    .setName("staff")
    .setDescription("Staff tools")
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand((s) => s.setName("panel").setDescription("Staff panel: money, items, refunds, moderation, strikes, clock-in"))
    .addSubcommand((s) =>
      s
        .setName("strike")
        .setDescription("Give a player a strike (3 strikes is a ban)")
        .addStringOption((o) => o.setName("gamertag").setDescription("Exactly as shown in-game").setRequired(true).setMaxLength(32))
        .addStringOption((o) => o.setName("reason").setDescription("What it's for. The player sees this.").setRequired(true).setMaxLength(500))
        .addStringOption((o) => o.setName("proof").setDescription("Clip or screenshot link").setMaxLength(1000)),
    )
    .addSubcommand((s) =>
      s
        .setName("give")
        .setDescription("Give currency to a player")
        .addUserOption((o) => o.setName("user").setDescription("Player").setRequired(true))
        .addStringOption(currencyOpt)
        .addIntegerOption((o) => o.setName("amount").setDescription("Amount").setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName("take")
        .setDescription("Take currency from a player")
        .addUserOption((o) => o.setName("user").setDescription("Player").setRequired(true))
        .addStringOption(currencyOpt)
        .addIntegerOption((o) => o.setName("amount").setDescription("Amount").setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName("lookup")
        .setDescription("A player's gamertag, rank and strikes")
        .addUserOption((o) => o.setName("user").setDescription("Discord member"))
        .addStringOption((o) => o.setName("gamertag").setDescription("Or their gamertag").setMaxLength(32)),
    )
    .addSubcommand((s) => s.setName("blacklist").setDescription("Players banned by the 3-strike rule"))
    .addSubcommand((s) => s.setName("ticket-add").setDescription("Let someone see this ticket (inside a ticket)").addUserOption((o) => o.setName("user").setDescription("Who").setRequired(true)))
    .addSubcommand((s) => s.setName("ticket-remove").setDescription("Remove someone from this ticket (inside a ticket)").addUserOption((o) => o.setName("user").setDescription("Who").setRequired(true))),

  // ── Admins ──
  new SlashCommandBuilder()
    .setName("server")
    .setDescription("Server owner and admin tools")
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand((s) => s.setName("panel").setDescription("Owner panel: feature switches, onboarding, setup and every settings page"))
    .addSubcommand((s) => s.setName("setup").setDescription("Open the setup wizard just for you"))
    .addSubcommand((s) => s.setName("dashboard").setDescription("Link to this server's KOBAbot dashboard"))
    .addSubcommand((s) =>
      s
        .setName("config")
        .setDescription("Open a settings page in the dashboard")
        .addStringOption((o) =>
          o
            .setName("section")
            .setDescription("Which settings")
            .setRequired(true)
            .addChoices(...Object.entries(CONFIG_PAGES).map(([value, p]) => ({ name: p.label, value }))),
        ),
    )
    .addSubcommand((s) => s.setName("servers").setDescription("Your Rust servers: on or off, last sync, last wipe"))
    .addSubcommand((s) => s.setName("backup").setDescription("Back up or restore this Discord and KOBAbot settings"))
    .addSubcommand((s) => s.setName("template").setDescription("Apply or save a server template"))
    .addSubcommand((s) => s.setName("announce").setDescription("Schedule Discord and in-game announcements"))
    .addSubcommand((s) => s.setName("kits").setDescription("Make and edit kits"))
    .addSubcommand((s) => s.setName("sales").setDescription("See shop sales"))
    .addSubcommand((s) =>
      s
        .setName("giveaway")
        .setDescription("Start a giveaway in this channel")
        .addStringOption((o) => o.setName("prize").setDescription("What they win").setRequired(true).setMaxLength(100))
        .addStringOption((o) => o.setName("duration").setDescription("How long, like 30m, 2h or 3d").setRequired(true).setMaxLength(20))
        .addIntegerOption((o) => o.setName("winners").setDescription("How many winners (default 1)").setMinValue(1).setMaxValue(20))
        .addRoleOption((o) => o.setName("role").setDescription("Only members with this role can enter"))
        .addStringOption((o) => o.setName("details").setDescription("Anything else").setMaxLength(500)),
    )
    .addSubcommand((s) =>
      s
        .setName("poll")
        .setDescription("Post a poll in this channel")
        .addStringOption((o) => o.setName("question").setDescription("The question").setRequired(true).setMaxLength(200))
        .addStringOption((o) => o.setName("choices").setDescription("Choices split by |, like Red | Blue | Green").setRequired(true).setMaxLength(900))
        .addStringOption((o) => o.setName("duration").setDescription("How long, like 2h or 3d (empty = until you end it)").setMaxLength(20)),
    )
    .addSubcommand((s) =>
      s
        .setName("voucher")
        .setDescription("Make a redeem code (currency, a role, or both)")
        .addStringOption((o) => o.setName("code").setDescription("The code (empty = random)").setMaxLength(24))
        .addStringOption((o) => o.setName("currency").setDescription("Currency to give").setAutocomplete(true))
        .addIntegerOption((o) => o.setName("amount").setDescription("How much").setMinValue(1))
        .addRoleOption((o) => o.setName("role").setDescription("Role to give"))
        .addIntegerOption((o) => o.setName("uses").setDescription("How many people can use it (default 1)").setMinValue(1).setMaxValue(100000))
        .addIntegerOption((o) => o.setName("days").setDescription("Expires after this many days").setMinValue(1).setMaxValue(365)),
    )
    .addSubcommand((s) =>
      s
        .setName("license")
        .setDescription("KOBAbot Pro or Max license keys")
        .addStringOption((o) =>
          o
            .setName("action")
            .setDescription("What to do")
            .setRequired(true)
            .addChoices({ name: "Activate on this server", value: "activate" }, { name: "Take off its server", value: "release" }, { name: "Give to someone", value: "transfer" }, { name: "My keys", value: "status" }),
        )
        .addStringOption((o) => o.setName("key").setDescription("The license key").setMaxLength(24))
        .addUserOption((o) => o.setName("user").setDescription("Who gets it (Give to someone)")),
    )
    .addSubcommand((s) =>
      s
        .setName("partner")
        .setDescription("Partnerships with other servers")
        .addStringOption((o) => o.setName("action").setDescription("What to do").setRequired(true).addChoices({ name: "Request", value: "request" }, { name: "See all", value: "status" })),
    )
    .addSubcommand((s) => s.setName("network").setDescription("Partner networks: shared currency, approve new servers"))
    .addSubcommand((s) =>
      s
        .setName("post")
        .setDescription("Post a KOBAbot panel in this channel for everyone")
        .addStringOption((o) =>
          o
            .setName("panel")
            .setDescription("Which panel")
            .setRequired(true)
            .addChoices(
              { name: "Player panel (menu, shop, wallet, daily, link)", value: "player" },
              { name: "Shop", value: "shop" },
              { name: "Games", value: "games" },
              { name: "Looking for group", value: "lfg" },
              { name: "Support tickets", value: "tickets" },
              { name: "Bounty board", value: "bounties" },
              { name: "VIP store", value: "vip" },
              { name: "Self-assign role menu", value: "roles" },
              { name: "Captcha verify", value: "verify" },
              { name: "Where do you play? (Xbox, PlayStation, Steam roles)", value: "platform" },
              { name: "Staff panel", value: "staff" },
              { name: "Owner panel", value: "owner" },
              { name: "Setup wizard", value: "setup" },
            ),
        )
        .addStringOption((o) => o.setName("shop").setDescription("Which shop (for Shop)").setAutocomplete(true))
        .addStringOption((o) => o.setName("menu").setDescription("Which role menu (for Self-assign role menu)").setAutocomplete(true)),
    ),
  new SlashCommandBuilder()
    .setName("nuke")
    .setDescription("Server owner only: wipe every channel and role, or rebuild from the backup")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addBooleanOption((o) => o.setName("restore").setDescription("Rebuild from the backup saved by the last nuke")),
  // Server-installed, used in servers. Saying so explicitly lets Discord list them on the bot's profile.
].map((c) => c.setIntegrationTypes(ApplicationIntegrationType.GuildInstall).setContexts(InteractionContextType.Guild).toJSON());

/**
 * KOBA developer tools. Never registered globally: only in the KOBA dev server (DEV_GUILD_ID),
 * defaulted to Administrator there, and every use is checked against STAFF_USER_IDS.
 */
export const devCommandData = [
  new SlashCommandBuilder()
    .setName("admin")
    .setDescription("KOBA developer tools")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) => s.setName("bio").setDescription("Get a bot description with clickable commands to paste")),
].map((c) => c.setContexts(InteractionContextType.Guild).toJSON());

/** A private reply with one button to a dashboard or site page. */
function linkReply(title: string, text: string, url: string | null, label: string) {
  if (!url) return { embeds: [embed().setTitle(title).setDescription("The dashboard address isn't set up yet.")], ...PRIVATE };
  return { embeds: [embed().setTitle(title).setDescription(text)], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(url, label))], ...PRIVATE };
}

const dashPage = (guildId: string, key: string) => {
  const p = CONFIG_PAGES[key]!;
  return linkReply(p.label, "Open this in the dashboard.", dashboardUrl(guildId, p.path), `Open ${p.label}`);
};

const ts = (d: Date, style = "d") => `<t:${Math.floor(d.getTime() / 1000)}:${style}>`;

const strikeLine = (s: { level: number; createdAt: Date; reason: string; expiresAt: Date | null }) =>
  `**${strikeLabel(s.level)}** · ${ts(s.createdAt)} · ${s.reason}${s.expiresAt ? ` · ends ${ts(s.expiresAt, "R")}` : ""}`;

async function serversView(guildId: string) {
  const servers = await prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true, enabled: true }, orderBy: { name: "asc" } });
  const wipes = await wipeViews(servers.map((s) => s.id));
  return servers.map((s) => ({ ...s, wipe: wipes.find((w) => w.serverId === s.id) }));
}

async function requireStaffHere(i: ChatInputCommandInteraction) {
  if (!(await isStaff(i.guildId!, i.member, i.memberPermissions))) throw new UserError("staff", "Only staff can use this.");
}

async function staffCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  await requireStaffHere(i);
  const sub = i.options.getSubcommand();
  switch (sub) {
    case "panel":
      return void (await i.reply({ ...buildStaffPanel(), ...PRIVATE }));
    case "strike": {
      const s = await issueStrike(guildId, i.user.id, { gamertag: i.options.getString("gamertag", true), reason: i.options.getString("reason", true), proof: i.options.getString("proof") ?? "" });
      await audit(guildId, i.user.id, "strike.issue", s.gamertag, { level: s.level, strikeId: s.id });
      return void (await i.reply({ embeds: [embed().setTitle("Strike given").setDescription(`**${s.gamertag}** now has **${strikeLabel(s.level)}**.\n${s.reason}`)], ...PRIVATE }));
    }
    case "give":
    case "take": {
      const user = i.options.getUser("user", true);
      const currency = await findCurrency(guildId, i.options.getString("currency", true));
      const amount = i.options.getInteger("amount", true) * (sub === "take" ? -1 : 1);
      const w = await adminAdjust(currency.id, user.id, amount, i.user.id);
      await audit(guildId, i.user.id, `economy.${sub}`, user.id, { currencyId: currency.id, amount });
      return void (await i.reply({ embeds: [embed().setDescription(`${user} now has ${currency.emoji} **${formatAmount(w.balance)} ${currency.name}**.`)], ...PRIVATE }));
    }
    case "lookup": {
      const user = i.options.getUser("user");
      let tag = i.options.getString("gamertag")?.trim() || null;
      let discordId = user?.id ?? null;
      if (user) tag = (await linkedGamertag(guildId, user.id)) ?? tag;
      else if (tag) discordId = (await prisma.playerLink.findFirst({ where: { guildId, gamertag: { equals: tag, mode: "insensitive" } } }))?.discordId ?? null;
      if (!tag && !discordId) throw new UserError("lookup", "Pick a member or type a gamertag.");
      const strikes = tag
        ? await prisma.strike.findMany({ where: { guildId, key: tag.toLowerCase(), status: "active", OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, orderBy: { createdAt: "asc" } })
        : [];
      const e = tag ? await rankEmbed(tag) : embed().setTitle("No gamertag linked");
      e.setDescription([discordId ? `Discord: <@${discordId}>` : "Discord: not linked", `Gamertag: ${tag ?? "not linked"}`].join("\n"));
      e.addFields({ name: `Active strikes (${strikes.length})`, value: strikes.length ? strikes.map(strikeLine).join("\n").slice(0, 1024) : "None" });
      return void (await i.reply({ embeds: [e], ...PRIVATE, allowedMentions: { parse: [] } }));
    }
    case "ticket-add":
    case "ticket-remove":
      return void (await ticketCommand(i, sub === "ticket-add" ? "add" : "remove"));
    case "blacklist": {
      const now = new Date();
      const rows = await prisma.strike.findMany({ where: { guildId, level: 3, status: "active", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, orderBy: { createdAt: "desc" }, take: 50 });
      const text = rows.length ? rows.map((s) => `**${s.gamertag}** · ${ts(s.createdAt)} · ${s.reason}`).join("\n").slice(0, 4000) : "Nobody is banned by the 3-strike rule.";
      return void (await i.reply({ embeds: [embed().setTitle("Blacklist").setDescription(text)], ...PRIVATE }));
    }
  }
}

/** /admin: KOBA developers only, whatever server it is used in. */
async function devCommand(i: ChatInputCommandInteraction) {
  if (!isDevStaff(i.user.id)) throw new UserError("dev_only", "This command is for KOBA developers only.");
  switch (i.options.getSubcommand()) {
    case "bio":
      return void (await bioCommand(i));
  }
}

async function serverCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  const sub = i.options.getSubcommand();
  switch (sub) {
    case "setup":
      return void (await i.reply({ ...(await buildSetupPanel(guildId)), ...PRIVATE }));
    case "panel":
      return void (await i.reply({ ...ownerHubView(), ...PRIVATE }));
    case "post":
      return void (await postCommand(i));
    case "dashboard":
      return void (await i.reply(linkReply("Dashboard", "Manage KOBAbot for this server.", dashboardUrl(guildId), "Open the dashboard")));
    case "config":
      return void (await i.reply(dashPage(guildId, CONFIG_PAGES[i.options.getString("section", true)] ? i.options.getString("section", true) : "settings")));
    case "servers": {
      const rows = await serversView(guildId);
      const text = rows.length
        ? rows.map((s) => `**${s.name}** · ${s.enabled ? "on" : "off"} · ${s.wipe?.synced ? `last sync ${s.wipe.synced}` : "not synced yet"}${s.wipe?.wiped ? ` · wiped ${s.wipe.wiped}` : ""}`).join("\n")
        : "No Rust servers added yet.";
      const url = dashboardUrl(guildId, "/servers");
      return void (await i.reply({ embeds: [embed().setTitle("Servers").setDescription(text)], components: url ? [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(url, "Open servers"))] : [], ...PRIVATE }));
    }
    case "backup":
      return void (await i.reply(dashPage(guildId, "backup")));
    case "template":
      return void (await i.reply(dashPage(guildId, "templates")));
    case "announce":
      return void (await i.reply(dashPage(guildId, "announcements")));
    case "kits":
      return void (await i.reply(dashPage(guildId, "kits")));
    case "sales":
      return void (await i.reply(dashPage(guildId, "sales")));
    case "giveaway":
      return void (await giveawayCommand(i));
    case "poll":
      return void (await pollCommand(i));
    case "voucher":
      return void (await voucherCommand(i));
    case "license":
      return void (await licenseCommand(i));
    case "partner":
      return void (await partnerCommand(i));
    case "network":
      return void (await networkCommand(i, "admin"));
  }
}

async function postCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
  const panel = i.options.getString("panel", true);
  if (panel === "player") await i.channel.send(buildPlayerPanel(i.guild!.name));
  else if (panel === "staff") await i.channel.send(buildStaffPanel());
  else if (panel === "games") await i.channel.send(buildGamesPanel());
  else if (panel === "lfg") await i.channel.send(buildLfgPanel());
  else if (panel === "tickets") await i.channel.send(buildTicketPanel());
  else if (panel === "setup") await i.channel.send(await buildSetupPanel(guildId));
  else if (panel === "owner") await i.channel.send(ownerHubView());
  else if (panel === "verify") await i.channel.send(buildVerifyPanel(i.guild!.name));
  else if (panel === "platform") await i.channel.send(buildPlatformPanel());
  else if (panel === "vip") await i.channel.send(await buildVipPanel(guildId));
  else if (panel === "bounties") await i.channel.send(await buildBountyBoard(guildId));
  else if (panel === "roles") {
    if (!i.options.getString("menu")) throw new UserError("menu", "Pick which role menu in the menu option.");
    return void (await postRoleMenu(i));
  } else if (panel === "shop") {
    const name = i.options.getString("shop");
    if (!name) throw new UserError("shop", "Pick which shop in the shop option.");
    const shop = await findShop(guildId, name);
    const msg = await i.channel.send(await buildShopPanel(shop.id));
    await prisma.shop.update({ where: { id: shop.id }, data: { panelChannelId: msg.channelId, panelMessageId: msg.id } });
  }
  await i.reply({ embeds: [embed().setDescription("Panel posted.")], ...PRIVATE });
}

export async function handleCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  try {
    switch (i.commandName) {
      case "menu":
        return void (await playerHubCommand(i));
      case "shop":
        return void (await i.reply({ ...(await shopPicker(guildId, memberRoleIds(i.member))), ...PRIVATE }));
      case "play":
        // One command, one panel: every game starts from its buttons.
        return void (await i.reply({ ...buildGamesPanel(), ...PRIVATE }));
      case "link": {
        const tag = i.options.getString("gamertag")?.trim();
        if (!tag && (await linkFromIdentity(i))) return;
        if (!tag) return void (await i.showModal(linkModal()));
        const saved = await linkGamertag(guildId, i.user.id, tag);
        await giveLinkRole(i);
        return void (await i.reply({ ...(await linkedReply(saved, i.user.id)), ...PRIVATE }));
      }
      case "staff":
        return await staffCommand(i);
      case "server":
        return await serverCommand(i);
      case "admin":
        return await devCommand(i);
      case "nuke":
        return await nukeCommand(i);
    }
  } catch (err) {
    await replyError(i, err);
  }
}

async function findCurrency(guildId: string, value: string) {
  const c =
    (await prisma.currency.findFirst({ where: { guildId, id: value } })) ??
    (await prisma.currency.findFirst({ where: { guildId, name: { equals: value, mode: "insensitive" } } }));
  if (!c) throw new UserError("no_currency", `There's no currency called "${value}".`);
  return c;
}

async function findShop(guildId: string, value: string) {
  const s =
    (await prisma.shop.findFirst({ where: { guildId, id: value } })) ??
    (await prisma.shop.findFirst({ where: { guildId, name: { equals: value, mode: "insensitive" } } }));
  if (!s) throw new UserError("no_shop", `There's no shop called "${value}".`);
  return s;
}

export async function handleAutocomplete(i: AutocompleteInteraction) {
  const focused = i.options.getFocused(true);
  const q = String(focused.value);
  const where = { guildId: i.guildId!, name: { contains: q, mode: "insensitive" as const } };
  if (focused.name === "menu") {
    const menus = await prisma.roleMenu.findMany({ where: { guildId: i.guildId!, name: { contains: q, mode: "insensitive" } }, take: 25, orderBy: { name: "asc" } });
    return void (await i.respond(menus.map((m) => ({ name: m.name, value: m.id }))).catch(() => {}));
  }
  const rows =
    focused.name === "shop"
      ? await prisma.shop.findMany({ where: { ...where, system: false }, take: 25, orderBy: { name: "asc" } })
      : await prisma.currency.findMany({ where: { ...where, archived: false }, take: 25, orderBy: { name: "asc" } });
  await i.respond(rows.map((r) => ({ name: r.name, value: r.id }))).catch(() => {});
}
