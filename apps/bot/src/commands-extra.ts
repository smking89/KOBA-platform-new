import { ActionRowBuilder, ButtonBuilder, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { UserError, issueStrike, myStrikes, prisma, rankCard, rankKey, strikeLabel, wipeViews } from "@kobabot/core";
import { bagView, balanceView, buildPlayerPanel } from "./panels/player";
import { buildShopPanel } from "./panels/shop";
import { buildSetupPanel } from "./panels/setup";
import { buildStaffPanel } from "./panels/staff";
import { PRIVATE, dashboardUrl, embed, isStaff, linkButton } from "./ui";

/**
 * Commands carried over from the old KOBAbot, by their old names, for the
 * features the new KOBAbot has. Settings live in the dashboard, so the old
 * /config, /server and admin commands open the matching dashboard page.
 */

/** Dashboard pages that /config can open. */
const CONFIG_PAGES: Record<string, { label: string; path: string }> = {
  shops: { label: "Shops and products", path: "/shops" },
  currencies: { label: "Currencies and economy", path: "/currencies" },
  kits: { label: "Items and kits", path: "/items" },
  killfeed: { label: "Killfeed", path: "/killfeed" },
  messages: { label: "Messages", path: "/messages" },
  announcements: { label: "Announcements", path: "/broadcasts" },
  staff: { label: "Staff", path: "/staff" },
  strikes: { label: "Strikes and blacklists", path: "/strikes" },
  rankings: { label: "Rankings", path: "/rankings" },
  zones: { label: "ZORP and ORP", path: "/zones" },
  servers: { label: "Rust servers", path: "/servers" },
  games: { label: "Games", path: "/games" },
  templates: { label: "Server templates", path: "/templates" },
  backup: { label: "Backup and restore", path: "/backup" },
  purchases: { label: "Shop sales", path: "/purchases" },
  settings: { label: "Settings", path: "/settings" },
};

/** Commands staff (not only Manage Server) can use. Hidden from players in Discord. */
export const STAFF_COMMANDS = new Set(["staff", "mod-panel", "strike"]);

const ADMIN = PermissionFlagsBits.ManageGuild;

export const extraCommandData = [
  // Players
  new SlashCommandBuilder().setName("commands").setDescription("List every command your roles can use"),
  new SlashCommandBuilder().setName("claim").setDescription("See and claim what you bought or won"),
  new SlashCommandBuilder()
    .setName("coins")
    .setDescription("Your wallet")
    .addSubcommand((s) => s.setName("balance").setDescription("See all your currencies"))
    .addSubcommand((s) => s.setName("send").setDescription("Send currency to another player (same as /pay)")),
  new SlashCommandBuilder().setName("unlink").setDescription("Unlink your gamertag from your Discord"),
  new SlashCommandBuilder().setName("progression").setDescription("See your rank, level, XP and prestige"),
  new SlashCommandBuilder().setName("strikes").setDescription("See your strikes on this server"),
  new SlashCommandBuilder().setName("wipe").setDescription("See when each server last wiped, with the map"),
  new SlashCommandBuilder().setName("team").setDescription("Open your KOBA clan"),
  new SlashCommandBuilder().setName("market").setDescription("Open the KOBA player marketplace"),
  new SlashCommandBuilder().setName("features").setDescription("Every KOBAbot feature in one place"),
  // Staff
  new SlashCommandBuilder().setName("mod-panel").setDescription("Open the staff tools (give, refund, kick, ban) just for you").setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder()
    .setName("strike")
    .setDescription("Give a player a strike (3 strikes is a ban)")
    .setDefaultMemberPermissions(ADMIN)
    .addStringOption((o) => o.setName("gamertag").setDescription("Exactly as shown in-game").setRequired(true).setMaxLength(32))
    .addStringOption((o) => o.setName("reason").setDescription("What it's for. The player sees this.").setRequired(true).setMaxLength(500))
    .addStringOption((o) => o.setName("proof").setDescription("Clip or screenshot link").setMaxLength(1000)),
  // Admins
  new SlashCommandBuilder().setName("admin-panel").setDescription("Open the setup wizard just for you").setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder().setName("owner-panel").setDescription("Open the setup wizard just for you").setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder().setName("player-panel").setDescription("Post the player panel in this channel").setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder()
    .setName("shop-panel")
    .setDescription("Post a shop panel in this channel")
    .setDefaultMemberPermissions(ADMIN)
    .addStringOption((o) => o.setName("shop").setDescription("Which shop").setRequired(true).setAutocomplete(true)),
  new SlashCommandBuilder()
    .setName("config")
    .setDescription("Open a settings page in the dashboard")
    .setDefaultMemberPermissions(ADMIN)
    .addStringOption((o) =>
      o
        .setName("section")
        .setDescription("Which settings")
        .setRequired(true)
        .addChoices(...Object.entries(CONFIG_PAGES).map(([value, p]) => ({ name: p.label, value }))),
    ),
  new SlashCommandBuilder()
    .setName("server")
    .setDescription("Your Rust servers")
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand((s) => s.setName("status").setDescription("Servers, last sync and last wipe"))
    .addSubcommand((s) => s.setName("manage").setDescription("Add or change Rust servers in the dashboard"))
    .addSubcommand((s) => s.setName("backup").setDescription("Back up or restore this Discord and KOBAbot settings"))
    .addSubcommand((s) => s.setName("template").setDescription("Apply or save a server template")),
  new SlashCommandBuilder().setName("announcements").setDescription("Schedule Discord and in-game announcements").setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder().setName("kit-panel").setDescription("Make and edit kits").setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder().setName("shop-report").setDescription("See shop sales").setDefaultMemberPermissions(ADMIN),
].map((c) => c.setDMPermission(false).toJSON());

const EXTRA = new Set(extraCommandData.map((c) => c.name));
export const isExtraCommand = (name: string) => EXTRA.has(name);

function webUrl(path: string) {
  const base = process.env.WEB_URL?.replace(/\/+$/, "");
  return base ? base + path : null;
}

/** A private reply with one button to a dashboard or site page. */
function linkReply(title: string, text: string, url: string | null, label: string) {
  if (!url) return { embeds: [embed().setTitle(title).setDescription("The dashboard address isn't set up yet.")], ...PRIVATE };
  return {
    embeds: [embed().setTitle(title).setDescription(text)],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(url, label))],
    ...PRIVATE,
  };
}

const dash = (guildId: string, page: string) => dashboardUrl(guildId, page);

async function requireStaffHere(i: ChatInputCommandInteraction) {
  if (!(await isStaff(i.guildId!, i.member, i.memberPermissions))) throw new UserError("staff", "Only staff can use this.");
}

/** Handles a command from extraCommandData. `help` is /help's view, shared with /commands. */
export async function handleExtraCommand(i: ChatInputCommandInteraction, help: () => Promise<{ embeds: unknown[] }>) {
  const guildId = i.guildId!;
  switch (i.commandName) {
    case "commands":
      return void (await i.reply({ ...(await help()), ...PRIVATE } as never));
    case "claim":
      return void (await i.reply({ ...(await bagView(guildId, i.user.id)), ...PRIVATE }));
    case "coins":
      if (i.options.getSubcommand() === "balance") return void (await i.reply({ ...(await balanceView(guildId, i.user.id)), ...PRIVATE }));
      return void (await i.reply({ embeds: [embed().setDescription("Use `/pay` to pick who to send to, the currency and how much.")], ...PRIVATE }));
    case "unlink": {
      const { count } = await prisma.playerLink.deleteMany({ where: { guildId, discordId: i.user.id } });
      return void (await i.reply({ embeds: [embed().setTitle("Unlinked").setDescription(count ? "Your gamertag is no longer linked here. Use `/link` to link again." : "You don't have a gamertag linked here.")], ...PRIVATE }));
    }
    case "progression": {
      const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: i.user.id } } });
      if (!link) throw new UserError("link", "Link your gamertag first with `/link`.");
      const p = await prisma.rankedPlayer.findUnique({ where: { key: rankKey(link.gamertag) } });
      const c = rankCard(p);
      return void (await i.reply({
        embeds: [
          embed()
            .setTitle(`${link.gamertag} · ${c.tier.label}`)
            .addFields(
              { name: "Rank score", value: String(c.score), inline: true },
              { name: "Level", value: String(c.level), inline: true },
              { name: "XP", value: String(c.xp), inline: true },
              { name: "Prestige", value: String(c.prestige), inline: true },
            ),
        ],
        ...PRIVATE,
      }));
    }
    case "strikes": {
      const rows = (await myStrikes(guildId, i.user.id)).filter((s) => s.status === "active");
      const text = rows.length
        ? rows.map((s) => `**${strikeLabel(s.level)}** · <t:${Math.floor(s.createdAt.getTime() / 1000)}:d> · ${s.reason}${s.expiresAt ? ` · ends <t:${Math.floor(s.expiresAt.getTime() / 1000)}:R>` : ""}`).join("\n").slice(0, 4000)
        : "You have no strikes here.";
      return void (await i.reply({ embeds: [embed().setTitle("Your strikes").setDescription(text)], ...PRIVATE }));
    }
    case "wipe": {
      const servers = await prisma.gameServer.findMany({ where: { guildId, enabled: true }, select: { id: true } });
      const views = await wipeViews(servers.map((s) => s.id));
      const text = views.length
        ? views.map((v) => `**${v.name}** · ${v.wiped ? `wiped ${v.wiped}` : "wipe date not known yet"}${v.size ? ` · map ${v.size}` : ""}${v.seed != null ? ` · seed ${v.seed}` : ""}`).join("\n")
        : "No server has synced yet.";
      return void (await i.reply({ embeds: [embed().setTitle("Wipes").setDescription(text)], ...PRIVATE }));
    }
    case "team":
      return void (await i.reply(linkReply("Your clan", "Clans live on your KOBA account: make one, invite players, see your clan score.", webUrl("/me/clan"), "Open my clan")));
    case "market":
      return void (await i.reply(linkReply("KOBA Marketplace", "Buy and sell with other players.", webUrl("/market"), "Open the marketplace")));
    case "features":
      return void (await i.reply({
        embeds: [
          embed()
            .setTitle("KOBAbot features")
            .setDescription(
              [
                "**Shops** · many shops, many currencies, kits delivered in-game (`/shop`)",
                "**Wallet** · balances, daily reward, paying players (`/balance`, `/daily`, `/pay`)",
                "**Games** · solo and multiplayer games (`/play`)",
                "**Rankings** · ranked kills, levels and prestige (`/top`, `/progression`)",
                "**Base protection** · ZORP and ORP (`/orp`)",
                "**Wipes** · wipe dates and maps (`/wipe`)",
                "**Staff** · staff tools, shifts, strikes and blacklists (`/staff`, `/strike`)",
                "**Killfeed, messages, announcements, templates, backups** · in the dashboard (`/dashboard`)",
                "Type `/commands` to see everything you can use.",
              ].join("\n"),
            ),
        ],
        ...PRIVATE,
      }));
    case "mod-panel":
      await requireStaffHere(i);
      return void (await i.reply({ ...buildStaffPanel(), ...PRIVATE }));
    case "strike": {
      await requireStaffHere(i);
      const s = await issueStrike(guildId, i.user.id, {
        gamertag: i.options.getString("gamertag", true),
        reason: i.options.getString("reason", true),
        proof: i.options.getString("proof") ?? "",
      });
      return void (await i.reply({ embeds: [embed().setTitle("Strike given").setDescription(`**${s.gamertag}** now has **${strikeLabel(s.level)}**.\n${s.reason}`)], ...PRIVATE }));
    }
    case "admin-panel":
    case "owner-panel":
      return void (await i.reply({ ...(await buildSetupPanel(guildId)), ...PRIVATE }));
    case "player-panel":
    case "shop-panel": {
      if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
      if (i.commandName === "player-panel") await i.channel.send(buildPlayerPanel(i.guild!.name));
      else {
        const value = i.options.getString("shop", true);
        const shop =
          (await prisma.shop.findFirst({ where: { guildId, id: value } })) ??
          (await prisma.shop.findFirst({ where: { guildId, name: { equals: value, mode: "insensitive" } } }));
        if (!shop) throw new UserError("no_shop", `There's no shop called "${value}".`);
        const msg = await i.channel.send(await buildShopPanel(shop.id));
        await prisma.shop.update({ where: { id: shop.id }, data: { panelChannelId: msg.channelId, panelMessageId: msg.id } });
      }
      return void (await i.reply({ embeds: [embed().setDescription("Panel posted.")], ...PRIVATE }));
    }
    case "config": {
      const page = CONFIG_PAGES[i.options.getString("section", true)] ?? CONFIG_PAGES.settings!;
      return void (await i.reply(linkReply(page.label, "Change these settings in the dashboard.", dash(guildId, page.path), `Open ${page.label}`)));
    }
    case "server": {
      const sub = i.options.getSubcommand();
      if (sub === "status") {
        const servers = await prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true, enabled: true, lastSyncAt: true }, orderBy: { name: "asc" } });
        const wipes = await wipeViews(servers.map((s) => s.id));
        const text = servers.length
          ? servers
              .map((s) => {
                const w = wipes.find((x) => x.serverId === s.id);
                return `**${s.name}** · ${s.enabled ? "on" : "off"} · ${w?.synced ? `last sync ${w.synced}` : "not synced yet"}${w?.wiped ? ` · wiped ${w.wiped}` : ""}`;
              })
              .join("\n")
          : "No Rust servers added yet. Add one with `/server manage`.";
        return void (await i.reply({ embeds: [embed().setTitle("Servers").setDescription(text)], components: dash(guildId, "/servers") ? [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(dash(guildId, "/servers")!, "Open servers"))] : [], ...PRIVATE }));
      }
      const pages = { manage: CONFIG_PAGES.servers!, backup: CONFIG_PAGES.backup!, template: CONFIG_PAGES.templates! } as const;
      const page = pages[sub as keyof typeof pages];
      return void (await i.reply(linkReply(page.label, "Open this in the dashboard.", dash(guildId, page.path), `Open ${page.label}`)));
    }
    case "announcements":
      return void (await i.reply(linkReply("Announcements", "Schedule Discord and in-game announcements.", dash(guildId, "/broadcasts"), "Open announcements")));
    case "kit-panel":
      return void (await i.reply(linkReply("Kits", "Make and edit kits with the item picker.", dash(guildId, "/items"), "Open kits")));
    case "shop-report":
      return void (await i.reply(linkReply("Shop sales", "Every purchase, refunds and best sellers.", dash(guildId, "/purchases"), "Open shop sales")));
  }
}
