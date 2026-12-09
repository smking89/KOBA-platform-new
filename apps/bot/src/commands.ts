import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { UserError, adminAdjust, prisma, transfer } from "@kobabot/core";
import { balanceView, bagView, buildPlayerPanel, dailyView, giveLinkRole, leaderboardView, linkGamertag, orpView, shopPicker } from "./panels/player";
import { buildShopPanel } from "./panels/shop";
import { buildSetupPanel } from "./panels/setup";
import { buildStaffPanel } from "./panels/staff";
import { buildGamesPanel } from "./panels/games";
import { STAFF_COMMANDS, extraCommandData, handleExtraCommand, isExtraCommand } from "./commands-extra";
import { PRIVATE, dashboardUrl, embed, formatAmount, isStaff, memberRoleIds, replyError } from "./ui";

/** Slash commands are the backup to the panels. */
export const commandData = [
  new SlashCommandBuilder().setName("help").setDescription("List every KOBAbot command"),
  new SlashCommandBuilder().setName("menu").setDescription("Open the player menu (shop, balance, daily, bag, link)"),
  new SlashCommandBuilder().setName("orp").setDescription("See your base protection (ORP)"),
  new SlashCommandBuilder().setName("dashboard").setDescription("Get the link to this server's KOBAbot dashboard"),
  // Hidden from players in Discord's command list. Staff roles without Manage
  // Server get it via Server Settings > Integrations > KOBAbot > /staff.
  new SlashCommandBuilder()
    .setName("staff")
    .setDescription("Open the staff tools (give, refund, kick, ban) just for you")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Open the setup wizard just for you")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("balance").setDescription("See all your currencies"),
  new SlashCommandBuilder().setName("daily").setDescription("Claim your daily reward"),
  new SlashCommandBuilder().setName("bag").setDescription("See and claim what you bought"),
  new SlashCommandBuilder().setName("shop").setDescription("Open the shops"),
  new SlashCommandBuilder().setName("top").setDescription("See the leaderboards"),
  new SlashCommandBuilder().setName("play").setDescription("Open the Games panel: every solo and multiplayer game"),
  new SlashCommandBuilder()
    .setName("link")
    .setDescription("Link your console gamertag")
    .addStringOption((o) => o.setName("gamertag").setDescription("Your Xbox or PlayStation name").setRequired(true)),
  new SlashCommandBuilder()
    .setName("pay")
    .setDescription("Send currency to another player")
    .addUserOption((o) => o.setName("user").setDescription("Who to pay").setRequired(true))
    .addStringOption((o) => o.setName("currency").setDescription("Which currency").setRequired(true).setAutocomplete(true))
    .addIntegerOption((o) => o.setName("amount").setDescription("How much").setRequired(true).setMinValue(1)),
  new SlashCommandBuilder()
    .setName("panel")
    .setDescription("Post a KOBAbot panel in this channel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName("player").setDescription("Post the player panel (shop, balance, daily, bag, link)"))
    .addSubcommand((s) => s.setName("staff").setDescription("Post the staff panel (give, refund, kick, ban)"))
    .addSubcommand((s) => s.setName("setup").setDescription("Post the setup wizard"))
    .addSubcommand((s) => s.setName("games").setDescription("Post the Games panel"))
    .addSubcommand((s) =>
      s
        .setName("shop")
        .setDescription("Post a shop panel")
        .addStringOption((o) => o.setName("shop").setDescription("Which shop").setRequired(true).setAutocomplete(true)),
    ),
  new SlashCommandBuilder()
    .setName("economy")
    .setDescription("Staff: give or take currency")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s
        .setName("give")
        .setDescription("Give currency to a player")
        .addUserOption((o) => o.setName("user").setDescription("Player").setRequired(true))
        .addStringOption((o) => o.setName("currency").setDescription("Currency").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("amount").setDescription("Amount").setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName("take")
        .setDescription("Take currency from a player")
        .addUserOption((o) => o.setName("user").setDescription("Player").setRequired(true))
        .addStringOption((o) => o.setName("currency").setDescription("Currency").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("amount").setDescription("Amount").setRequired(true).setMinValue(1)),
    ),
].map((c) => c.setDMPermission(false).toJSON()).concat(extraCommandData);

export async function handleCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  try {
    if (isExtraCommand(i.commandName)) return void (await handleExtraCommand(i, () => helpView(i)));
    switch (i.commandName) {
      case "help":
        await i.reply({ ...(await helpView(i)), ...PRIVATE });
        return;
      case "menu":
        await i.reply({ ...buildPlayerPanel(i.guild!.name), ...PRIVATE });
        return;
      case "orp":
        await i.reply({ ...(await orpView(guildId, i.user.id)), ...PRIVATE });
        return;
      case "dashboard": {
        const url = dashboardUrl(guildId);
        await i.reply({ embeds: [embed().setTitle("Dashboard").setDescription(url ? `Manage KOBAbot for this server here:\n${url}` : "The dashboard address isn't set up yet.")], ...PRIVATE });
        return;
      }
      case "staff":
        if (!(await isStaff(guildId, i.member, i.memberPermissions))) throw new UserError("staff", "Only staff can use the staff tools.");
        await i.reply({ ...buildStaffPanel(), ...PRIVATE });
        return;
      case "setup":
        await i.reply({ ...(await buildSetupPanel(guildId)), ...PRIVATE });
        return;
      case "balance":
        await i.reply({ ...(await balanceView(guildId, i.user.id)), ...PRIVATE });
        return;
      case "daily":
        await i.deferReply(PRIVATE);
        await i.editReply(await dailyView(guildId, i.user.id));
        return;
      case "bag":
        await i.reply({ ...(await bagView(guildId, i.user.id)), ...PRIVATE });
        return;
      case "top":
        await i.reply({ ...(await leaderboardView(guildId, i.user.id)), ...PRIVATE });
        return;
      case "play": {
        // One command, one panel: every game starts from its buttons.
        await i.reply({ ...buildGamesPanel(), ...PRIVATE });
        return;
      }
      case "shop":
        await i.reply({ ...(await shopPicker(guildId, memberRoleIds(i.member))), ...PRIVATE });
        return;
      case "link": {
        const tag = i.options.getString("gamertag", true).trim();
        const saved = await linkGamertag(guildId, i.user.id, tag);
        await giveLinkRole(i);
        await i.reply({ embeds: [embed().setTitle("Linked").setDescription(`Your gamertag is now **${saved}**.`)], ...PRIVATE });
        return;
      }
      case "pay": {
        const user = i.options.getUser("user", true);
        if (user.bot) throw new UserError("bot", "You can't pay a bot.");
        const currency = await findCurrency(guildId, i.options.getString("currency", true));
        const amount = i.options.getInteger("amount", true);
        const { from } = await transfer(currency.id, i.user.id, user.id, amount);
        await i.reply({
          embeds: [
            embed().setDescription(
              `You sent ${currency.emoji} **${formatAmount(amount)} ${currency.name}** to ${user}. You have ${formatAmount(from.balance)} left.`,
            ),
          ],
          ...PRIVATE,
        });
        return;
      }
      case "panel": {
        if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
        const sub = i.options.getSubcommand();
        if (sub === "player") {
          await i.channel.send(buildPlayerPanel(i.guild!.name));
        } else if (sub === "staff") {
          await i.channel.send(buildStaffPanel());
        } else if (sub === "games") {
          await i.channel.send(buildGamesPanel());
        } else if (sub === "setup") {
          await i.channel.send(await buildSetupPanel(guildId));
        } else {
          const shop = await findShop(guildId, i.options.getString("shop", true));
          const msg = await i.channel.send(await buildShopPanel(shop.id));
          await prisma.shop.update({ where: { id: shop.id }, data: { panelChannelId: msg.channelId, panelMessageId: msg.id } });
        }
        await i.reply({ embeds: [embed().setDescription("Panel posted.")], ...PRIVATE });
        return;
      }
      case "economy": {
        const user = i.options.getUser("user", true);
        const currency = await findCurrency(guildId, i.options.getString("currency", true));
        const amount = i.options.getInteger("amount", true) * (i.options.getSubcommand() === "take" ? -1 : 1);
        const w = await adminAdjust(currency.id, user.id, amount, i.user.id);
        await i.reply({
          embeds: [embed().setDescription(`${user} now has ${currency.emoji} **${formatAmount(w.balance)} ${currency.name}**.`)],
          ...PRIVATE,
        });
        return;
      }
    }
  } catch (err) {
    await replyError(i, err);
  }
}

/** One line per command and subcommand, built from commandData so it never goes out of date. */
async function helpView(i: ChatInputCommandInteraction) {
  const admin = i.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
  const staff = admin || (await isStaff(i.guildId!, i.member, i.memberPermissions));
  type Opt = { type: number; name: string; description: string };
  const player: string[] = [];
  const team: string[] = [];
  for (const c of commandData) {
    const staffCmd = STAFF_COMMANDS.has(c.name);
    const adminOnly = c.default_member_permissions != null && !staffCmd;
    if (adminOnly && !admin) continue;
    if (staffCmd && !staff) continue;
    const list = adminOnly || staffCmd ? team : player;
    const subs = ((c.options ?? []) as Opt[]).filter((o) => o.type === 1);
    if (subs.length) for (const sub of subs) list.push(`\`/${c.name} ${sub.name}\` · ${sub.description}`);
    else list.push(`\`/${c.name}\` · ${c.description}`);
  }
  const e = embed()
    .setTitle("KOBAbot commands")
    .setDescription("The panels and buttons do the same things. Type `/` and pick KOBAbot to see these in Discord.");
  for (const [name, lines] of [["Players", player], ["Staff and admins", team]] as const) {
    // Embed fields hold 1024 characters, so long lists continue in another field.
    let chunk: string[] = [];
    let first = true;
    const flush = () => {
      if (!chunk.length) return;
      e.addFields({ name: first ? name : `${name} (more)`, value: chunk.join("\n") });
      first = false;
      chunk = [];
    };
    for (const line of lines) {
      if ([...chunk, line].join("\n").length > 1024) flush();
      chunk.push(line);
    }
    flush();
  }
  return { embeds: [e] };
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
  const rows =
    focused.name === "shop"
      ? await prisma.shop.findMany({ where: { ...where, system: false }, take: 25, orderBy: { name: "asc" } })
      : await prisma.currency.findMany({ where: { ...where, archived: false }, take: 25, orderBy: { name: "asc" } });
  await i.respond(rows.map((r) => ({ name: r.name, value: r.id }))).catch(() => {});
}
