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
import { UserError, adminAdjust, isDevStaff, issueStrike, myStrikes, prisma, rankCard, rankKey, strikeLabel, transfer, wipeViews } from "@kobabot/core";
import { balanceView, bagView, buildPlayerPanel, dailyView, giveLinkRole, leaderboardView, linkGamertag, orpView, shopPicker } from "./panels/player";
import { buildShopPanel } from "./panels/shop";
import { buildSetupPanel } from "./panels/setup";
import { buildStaffPanel } from "./panels/staff";
import { buildGamesPanel } from "./panels/games";
import { buildLfgPanel, lfgCommand } from "./panels/lfg";
import { buildTicketPanel, supportCommand, ticketCommand } from "./panels/tickets";
import { nukeCommand } from "./panels/nuke";
import { passCommand } from "./panels/pass";
import { mention } from "./command-ids";
import { bioCommand } from "./panels/bio";
import { licenseCommand, partnerCommand } from "./panels/business";
import { networkCommand } from "./panels/network";
import { bountyCommand, buildBountyBoard, redeemCommand, referCommand, rivalCommand, voucherCommand } from "./panels/rewards";
import { giveawayCommand, pollCommand, postRoleMenu, rolesCommand } from "./panels/community";
import { PRIVATE, audit, dashboardUrl, embed, formatAmount, isStaff, linkButton, memberRoleIds, replyError } from "./ui";

/**
 * Slash commands are the backup to the panels. One parent command per area, grouped by who uses it:
 *   Players: /commands /help /me /shop /pay /play /top /team /wipe /lfg /ticket /roles /refer /bounty /rival
 *   Staff:   /staff (hidden from players)
 *   Admins:  /server /post /nuke (hidden from players)
 *   KOBA developers: /admin, registered only in the KOBA dev server (DEV_GUILD_ID) and checked
 *   against STAFF_USER_IDS, so no server owner or player ever sees it.
 * Staff and admin commands default to Manage Server, so Discord hides them from players. Staff
 * roles without it get /staff in Server Settings > Integrations > KOBAbot.
 */

const ADMIN = PermissionFlagsBits.ManageGuild;

/** Commands staff use. Everything else with a default permission is admin only. */
const STAFF_COMMANDS = new Set(["staff"]);

/** Dashboard pages /server config can open. */
const CONFIG_PAGES: Record<string, { label: string; path: string }> = {
  shops: { label: "Shops and products", path: "/shops" },
  currencies: { label: "Currencies and economy", path: "/currencies" },
  kits: { label: "Items and kits", path: "/items" },
  killfeed: { label: "Killfeed", path: "/killfeed" },
  messages: { label: "Messages", path: "/messages" },
  announcements: { label: "Announcements", path: "/broadcasts" },
  lfg: { label: "Looking for group", path: "/lfg" },
  tickets: { label: "Support tickets", path: "/tickets" },
  giveaways: { label: "Giveaways", path: "/giveaways" },
  polls: { label: "Polls", path: "/polls" },
  roles: { label: "Self-assign roles", path: "/roles" },
  rewards: { label: "Referrals, codes and bounties", path: "/rewards" },
  staff: { label: "Staff", path: "/staff" },
  strikes: { label: "Strikes", path: "/strikes" },
  rankings: { label: "Rankings", path: "/rankings" },
  zones: { label: "ZORP and ORP", path: "/zones" },
  servers: { label: "Rust servers", path: "/servers" },
  games: { label: "Games", path: "/games" },
  templates: { label: "Server templates", path: "/templates" },
  backup: { label: "Backup and restore", path: "/backup" },
  sales: { label: "Shop sales", path: "/purchases" },
  settings: { label: "Settings", path: "/settings" },
};

const currencyOpt = (o: import("discord.js").SlashCommandStringOption) => o.setName("currency").setDescription("Which currency").setRequired(true).setAutocomplete(true);
const shopOpt = (o: import("discord.js").SlashCommandStringOption) => o.setName("shop").setDescription("Which shop").setRequired(true).setAutocomplete(true);

export const commandData = [
  // ── Players ──
  new SlashCommandBuilder().setName("commands").setDescription("List every command your roles can use"),
  new SlashCommandBuilder().setName("help").setDescription("List every command your roles can use"),
  new SlashCommandBuilder()
    .setName("me")
    .setDescription("You: wallet, bag, gamertag, rank and more")
    .addSubcommand((s) => s.setName("menu").setDescription("Open the player menu just for you"))
    .addSubcommand((s) => s.setName("balance").setDescription("See all your currencies"))
    .addSubcommand((s) => s.setName("daily").setDescription("Claim your daily reward"))
    .addSubcommand((s) => s.setName("bag").setDescription("See and claim what you bought or won"))
    .addSubcommand((s) => s.setName("link").setDescription("Link your console gamertag").addStringOption((o) => o.setName("gamertag").setDescription("Your Xbox or PlayStation name").setRequired(true)))
    .addSubcommand((s) => s.setName("unlink").setDescription("Unlink your gamertag"))
    .addSubcommand((s) => s.setName("rank").setDescription("Your rank, level, XP and prestige"))
    .addSubcommand((s) => s.setName("strikes").setDescription("Your strikes on this server"))
    .addSubcommand((s) => s.setName("orp").setDescription("Your base protection (ORP)"))
    .addSubcommand((s) => s.setName("redeem").setDescription("Use a redeem code").addStringOption((o) => o.setName("code").setDescription("The code").setRequired(true).setMaxLength(24)))
    .addSubcommand((s) => s.setName("pass").setDescription("Your battle pass: tier, XP and rewards to claim"))
    .addSubcommand((s) => s.setName("badges").setDescription("Badges you've earned"))
    .addSubcommand((s) => s.setName("network").setDescription("Your partner network balance and exchange")),
  new SlashCommandBuilder()
    .setName("shop")
    .setDescription("Shops and the marketplace")
    .addSubcommand((s) => s.setName("open").setDescription("Open the shops"))
    .addSubcommand((s) => s.setName("market").setDescription("Open the KOBA player marketplace")),
  new SlashCommandBuilder()
    .setName("pay")
    .setDescription("Send currency to another player")
    .addUserOption((o) => o.setName("user").setDescription("Who to pay").setRequired(true))
    .addStringOption(currencyOpt)
    .addIntegerOption((o) => o.setName("amount").setDescription("How much").setRequired(true).setMinValue(1)),
  new SlashCommandBuilder().setName("play").setDescription("Open the Games panel: every solo and multiplayer game"),
  new SlashCommandBuilder().setName("top").setDescription("See the leaderboards"),
  new SlashCommandBuilder().setName("team").setDescription("Open your KOBA clan"),
  new SlashCommandBuilder().setName("wipe").setDescription("When each server last wiped, with the map"),
  new SlashCommandBuilder()
    .setName("lfg")
    .setDescription("Looking for group")
    .addSubcommand((s) =>
      s
        .setName("create")
        .setDescription("Post a group (leave the options empty to fill in a form)")
        .addStringOption((o) => o.setName("what").setDescription("What you're doing").setMinLength(3).setMaxLength(80))
        .addIntegerOption((o) => o.setName("size").setDescription("Group size, you included").setMinValue(2).setMaxValue(25))
        .addStringOption((o) => o.setName("note").setDescription("Anything else").setMaxLength(300)),
    )
    .addSubcommand((s) => s.setName("browse").setDescription("See open groups and join one"))
    .addSubcommand((s) => s.setName("close").setDescription("Close a group you made"))
    .addSubcommand((s) => s.setName("panel").setDescription("Open the LFG panel just for you")),
  new SlashCommandBuilder()
    .setName("ticket")
    .setDescription("Support tickets")
    .addSubcommand((s) => s.setName("open").setDescription("Open a private ticket with staff"))
    .addSubcommand((s) => s.setName("close").setDescription("Close this ticket (inside a ticket)")),

  new SlashCommandBuilder().setName("roles").setDescription("Pick roles for yourself: pings, platform, region and more"),
  new SlashCommandBuilder()
    .setName("refer")
    .setDescription("Invite friends and both get a reward")
    .addSubcommand((s) => s.setName("code").setDescription("Get your referral code"))
    .addSubcommand((s) => s.setName("redeem").setDescription("New here? Use a friend's code").addStringOption((o) => o.setName("code").setDescription("Their code").setRequired(true).setMaxLength(24)))
    .addSubcommand((s) => s.setName("top").setDescription("Top referrers")),
  new SlashCommandBuilder()
    .setName("bounty")
    .setDescription("Put currency on a player's head")
    .addSubcommand((s) =>
      s
        .setName("place")
        .setDescription("Place a bounty: whoever kills them on the server collects it")
        .addStringOption((o) => o.setName("gamertag").setDescription("Target's gamertag").setRequired(true).setMaxLength(32))
        .addStringOption(currencyOpt)
        .addIntegerOption((o) => o.setName("amount").setDescription("How much").setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) => s.setName("list").setDescription("See the bounty board")),
  new SlashCommandBuilder()
    .setName("rival")
    .setDescription("Race another player to a number of kills")
    .addSubcommand((s) =>
      s
        .setName("challenge")
        .setDescription("Challenge a player: first to the kills wins")
        .addUserOption((o) => o.setName("player").setDescription("Who").setRequired(true))
        .addIntegerOption((o) => o.setName("kills").setDescription("First to").setRequired(true).addChoices({ name: "3 kills", value: 3 }, { name: "5 kills", value: 5 }, { name: "10 kills", value: 10 })),
    )
    .addSubcommand((s) => s.setName("status").setDescription("Your rivalries and the score")),

  // ── Staff ──
  new SlashCommandBuilder()
    .setName("staff")
    .setDescription("Staff tools")
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand((s) => s.setName("panel").setDescription("Open the staff tools (give, refund, kick, ban) just for you"))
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
    .addSubcommand((s) => s.setName("network").setDescription("Partner networks: shared currency, approve new servers")),
  new SlashCommandBuilder()
    .setName("post")
    .setDescription("Post a KOBAbot panel in this channel")
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand((s) => s.setName("player").setDescription("The player panel (shop, balance, daily, bag, link)"))
    .addSubcommand((s) => s.setName("shop").setDescription("A shop panel").addStringOption(shopOpt))
    .addSubcommand((s) => s.setName("games").setDescription("The Games panel"))
    .addSubcommand((s) => s.setName("lfg").setDescription("The Looking for group panel"))
    .addSubcommand((s) => s.setName("tickets").setDescription("The Support tickets panel"))
    .addSubcommand((s) => s.setName("bounties").setDescription("The bounty board"))
    .addSubcommand((s) => s.setName("roles").setDescription("A self-assign role menu").addStringOption((o) => o.setName("menu").setDescription("Which menu").setRequired(true).setAutocomplete(true)))
    .addSubcommand((s) => s.setName("staff").setDescription("The staff panel (give, refund, kick, ban)"))
    .addSubcommand((s) => s.setName("setup").setDescription("The setup wizard")),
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

function webUrl(path: string) {
  const base = process.env.WEB_URL?.replace(/\/+$/, "");
  return base ? base + path : null;
}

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

async function linkedGamertag(guildId: string, discordId: string) {
  return (await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } }))?.gamertag ?? null;
}

async function rankEmbed(gamertag: string) {
  const c = rankCard(await prisma.rankedPlayer.findUnique({ where: { key: rankKey(gamertag) } }));
  return embed()
    .setTitle(`${gamertag} · ${c.tier.label}`)
    .addFields(
      { name: "Rank score", value: String(c.score), inline: true },
      { name: "Level", value: String(c.level), inline: true },
      { name: "XP", value: String(c.xp), inline: true },
      { name: "Prestige", value: String(c.prestige), inline: true },
    );
}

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

async function meCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  switch (i.options.getSubcommand()) {
    case "menu":
      return void (await i.reply({ ...buildPlayerPanel(i.guild!.name), ...PRIVATE }));
    case "balance":
      return void (await i.reply({ ...(await balanceView(guildId, i.user.id)), ...PRIVATE }));
    case "daily":
      await i.deferReply(PRIVATE);
      return void (await i.editReply(await dailyView(guildId, i.user.id)));
    case "bag":
      return void (await i.reply({ ...(await bagView(guildId, i.user.id)), ...PRIVATE }));
    case "link": {
      const saved = await linkGamertag(guildId, i.user.id, i.options.getString("gamertag", true).trim());
      await giveLinkRole(i);
      return void (await i.reply({ embeds: [embed().setTitle("Linked").setDescription(`Your gamertag is now **${saved}**.`)], ...PRIVATE }));
    }
    case "unlink": {
      const { count } = await prisma.playerLink.deleteMany({ where: { guildId, discordId: i.user.id } });
      return void (await i.reply({ embeds: [embed().setTitle("Unlinked").setDescription(count ? "Your gamertag is no longer linked here. Use `/me link` to link again." : "You don't have a gamertag linked here.")], ...PRIVATE }));
    }
    case "rank": {
      const tag = await linkedGamertag(guildId, i.user.id);
      if (!tag) throw new UserError("link", "Link your gamertag first with `/me link`.");
      return void (await i.reply({ embeds: [await rankEmbed(tag)], ...PRIVATE }));
    }
    case "strikes": {
      const rows = (await myStrikes(guildId, i.user.id)).filter((s) => s.status === "active" && (!s.expiresAt || s.expiresAt > new Date()));
      return void (await i.reply({ embeds: [embed().setTitle("Your strikes").setDescription(rows.length ? rows.map(strikeLine).join("\n").slice(0, 4000) : "You have no strikes here.")], ...PRIVATE }));
    }
    case "orp":
      return void (await i.reply({ ...(await orpView(guildId, i.user.id)), ...PRIVATE }));
    case "redeem":
      return void (await redeemCommand(i));
    case "network":
      return void (await networkCommand(i, "player"));
    case "pass":
    case "badges":
      return void (await passCommand(i, i.options.getSubcommand() as "pass" | "badges"));
  }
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
  const sub = i.options.getSubcommand();
  if (sub === "player") await i.channel.send(buildPlayerPanel(i.guild!.name));
  else if (sub === "staff") await i.channel.send(buildStaffPanel());
  else if (sub === "games") await i.channel.send(buildGamesPanel());
  else if (sub === "lfg") await i.channel.send(buildLfgPanel());
  else if (sub === "tickets") await i.channel.send(buildTicketPanel());
  else if (sub === "setup") await i.channel.send(await buildSetupPanel(guildId));
  else if (sub === "roles") await postRoleMenu(i);
  else if (sub === "bounties") await i.channel.send(await buildBountyBoard(guildId));
  else {
    const shop = await findShop(guildId, i.options.getString("shop", true));
    const msg = await i.channel.send(await buildShopPanel(shop.id));
    await prisma.shop.update({ where: { id: shop.id }, data: { panelChannelId: msg.channelId, panelMessageId: msg.id } });
  }
  await i.reply({ embeds: [embed().setDescription("Panel posted.")], ...PRIVATE });
}

export async function handleCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  try {
    switch (i.commandName) {
      case "commands":
      case "help":
        return void (await i.reply({ ...(await helpView(i)), ...PRIVATE }));
      case "me":
        return await meCommand(i);
      case "shop":
        if (i.options.getSubcommand() === "market") return void (await i.reply(linkReply("KOBA Marketplace", "Buy and sell with other players.", webUrl("/market"), "Open the marketplace")));
        return void (await i.reply({ ...(await shopPicker(guildId, memberRoleIds(i.member))), ...PRIVATE }));
      case "pay": {
        const user = i.options.getUser("user", true);
        if (user.bot) throw new UserError("bot", "You can't pay a bot.");
        const currency = await findCurrency(guildId, i.options.getString("currency", true));
        const amount = i.options.getInteger("amount", true);
        const { from } = await transfer(currency.id, i.user.id, user.id, amount);
        return void (await i.reply({
          embeds: [embed().setDescription(`You sent ${currency.emoji} **${formatAmount(amount)} ${currency.name}** to ${user}. You have ${formatAmount(from.balance)} left.`)],
          ...PRIVATE,
        }));
      }
      case "play":
        // One command, one panel: every game starts from its buttons.
        return void (await i.reply({ ...buildGamesPanel(), ...PRIVATE }));
      case "top":
        return void (await i.reply({ ...(await leaderboardView(guildId, i.user.id)), ...PRIVATE }));
      case "team":
        return void (await i.reply(linkReply("Your clan", "Clans live on your KOBA account: make one, invite players, see your clan score.", webUrl("/me/clan"), "Open my clan")));
      case "wipe": {
        const rows = (await serversView(guildId)).filter((s) => s.enabled && s.wipe);
        const text = rows.length
          ? rows.map((s) => `**${s.name}** · ${s.wipe!.wiped ? `wiped ${s.wipe!.wiped}` : "wipe date not known yet"}${s.wipe!.size ? ` · map ${s.wipe!.size}` : ""}${s.wipe!.seed != null ? ` · seed ${s.wipe!.seed}` : ""}`).join("\n")
          : "No server has synced yet.";
        return void (await i.reply({ embeds: [embed().setTitle("Wipes").setDescription(text)], ...PRIVATE }));
      }
      case "lfg":
        return await lfgCommand(i);
      case "roles":
        return await rolesCommand(i);
      case "refer":
        return await referCommand(i);
      case "bounty":
        return await bountyCommand(i);
      case "rival":
        return await rivalCommand(i);
      case "ticket":
        if (i.options.getSubcommand() === "open") return await supportCommand(i);
        return await ticketCommand(i);
      case "staff":
        return await staffCommand(i);
      case "server":
        return await serverCommand(i);
      case "admin":
        return await devCommand(i);
      case "post":
        return await postCommand(i);
      case "nuke":
        return await nukeCommand(i);
    }
  } catch (err) {
    await replyError(i, err);
  }
}

/** One line per command and subcommand, built from commandData so it never goes out of date. */
async function helpView(i: ChatInputCommandInteraction) {
  const admin = i.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
  const owner = i.guild?.ownerId === i.user.id || (i.memberPermissions?.has(PermissionFlagsBits.Administrator) ?? false);
  const staff = admin || (await isStaff(i.guildId!, i.member, i.memberPermissions));
  type Opt = { type: number; name: string; description: string };
  const groups = { Players: [] as string[], Staff: [] as string[], Admins: [] as string[] };
  for (const c of commandData) {
    if (c.name === "help") continue;
    const staffCmd = STAFF_COMMANDS.has(c.name);
    const adminOnly = c.default_member_permissions != null && !staffCmd;
    if (staffCmd && !staff) continue;
    if (adminOnly && !admin) continue;
    if (c.name === "nuke" && !owner) continue;
    const list = staffCmd ? groups.Staff : adminOnly ? groups.Admins : groups.Players;
    const subs = ((c.options ?? []) as Opt[]).filter((o) => o.type === 1);
    if (subs.length) for (const sub of subs) list.push(`${mention(`${c.name} ${sub.name}`)} · ${sub.description}`);
    else list.push(`${mention(c.name)} · ${c.description}`);
  }
  // Clickable mentions make lines longer, so the list spills into more embeds (6000 characters each).
  const embeds = [embed().setTitle("KOBAbot commands").setDescription("Tap a command to use it. The panels and buttons do the same things. You only see the commands you can use.")];
  let size = 200;
  const add = (name: string, value: string) => {
    if (size + name.length + value.length > 5500 && embeds.length < 10) {
      embeds.push(embed());
      size = 0;
    }
    embeds[embeds.length - 1]!.addFields({ name, value });
    size += name.length + value.length;
  };
  for (const [name, lines] of Object.entries(groups)) {
    // Embed fields hold 1024 characters, so long lists continue in another field.
    let chunk: string[] = [];
    let first = true;
    const flush = () => {
      if (!chunk.length) return;
      add(first ? name : `${name} (more)`, chunk.join("\n"));
      first = false;
      chunk = [];
    };
    for (const line of lines) {
      if ([...chunk, line].join("\n").length > 1024) flush();
      chunk.push(line);
    }
    flush();
  }
  return { embeds };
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
