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
import { buildGamesPanel, playCoinflipCommand, playDuelCommand } from "./panels/games";
import { playCasinoCommand, type CasinoGame } from "./panels/casino";
import { ARCADE_GAMES, ARCADE_NAMES, playArcadeCommand } from "./panels/arcade";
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
  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Games")
    .addSubcommand((s) => s.setName("games").setDescription("Open the Games panel"))
    .addSubcommand((s) =>
      s
        .setName("coinflip")
        .setDescription("Flip the KOBA coin")
        .addStringOption((o) => o.setName("currency").setDescription("What to bet").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("bet").setDescription("How much").setRequired(true).setMinValue(1))
        .addStringOption((o) => o.setName("side").setDescription("Your call").setRequired(true).addChoices({ name: "Heads", value: "heads" }, { name: "Tails", value: "tails" })),
    )
    .addSubcommand((s) =>
      s
        .setName("duel")
        .setDescription("Challenge a player to a coin flip")
        .addUserOption((o) => o.setName("opponent").setDescription("Who to duel").setRequired(true))
        .addStringOption((o) => o.setName("currency").setDescription("What to bet").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("bet").setDescription("How much each").setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName("dice")
        .setDescription("Bet on two dice: under 7, exactly 7, or over 7")
        .addStringOption((o) => o.setName("currency").setDescription("What to bet").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("bet").setDescription("How much").setRequired(true).setMinValue(1))
        .addStringOption((o) =>
          o.setName("pick").setDescription("Your call").setRequired(true).addChoices({ name: "Under 7 (2.4x)", value: "under" }, { name: "Exactly 7 (6x)", value: "seven" }, { name: "Over 7 (2.4x)", value: "over" }),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName("slots")
        .setDescription("Spin three reels of Rust loot")
        .addStringOption((o) => o.setName("currency").setDescription("What to bet").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("bet").setDescription("How much").setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName("wheel")
        .setDescription("Spin the wheel for up to 10x")
        .addStringOption((o) => o.setName("currency").setDescription("What to bet").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("bet").setDescription("How much").setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName("plinko")
        .setDescription("Peg Drop: drop a ball for up to 18x")
        .addStringOption((o) => o.setName("currency").setDescription("What to bet").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("bet").setDescription("How much").setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName("roulette")
        .setDescription("Red, black, a dozen, or one number")
        .addStringOption((o) => o.setName("currency").setDescription("What to bet").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("bet").setDescription("How much").setRequired(true).setMinValue(1))
        .addStringOption((o) =>
          o
            .setName("pick")
            .setDescription("What you bet on")
            .setRequired(true)
            .addChoices(
              { name: "Red (2x)", value: "red" },
              { name: "Black (2x)", value: "black" },
              { name: "Odd (2x)", value: "odd" },
              { name: "Even (2x)", value: "even" },
              { name: "1 to 18 (2x)", value: "low" },
              { name: "19 to 36 (2x)", value: "high" },
              { name: "1 to 12 (3x)", value: "d1" },
              { name: "13 to 24 (3x)", value: "d2" },
              { name: "25 to 36 (3x)", value: "d3" },
            ),
        )
        .addIntegerOption((o) => o.setName("number").setDescription("Or one number, 0 to 36, for 36x (overrides pick)").setMinValue(0).setMaxValue(36)),
    )
    .addSubcommand((s) =>
      s
        .setName("game")
        .setDescription("Open any other game: crash, mines, tower, loot box, jackpot, trivia and more")
        .addStringOption((o) => o.setName("name").setDescription("Which game").setRequired(true).addChoices(...ARCADE_GAMES.map((g) => ({ name: ARCADE_NAMES[g], value: g })))),
    )
    .addSubcommand((s) =>
      s
        .setName("blackjack")
        .setDescription("Beat the dealer to 21")
        .addStringOption((o) => o.setName("currency").setDescription("What to bet").setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName("bet").setDescription("How much").setRequired(true).setMinValue(1)),
    ),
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
].map((c) => c.setDMPermission(false).toJSON());

export async function handleCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  try {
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
        const sub = i.options.getSubcommand();
        if (sub === "games") await i.reply({ ...buildGamesPanel(), ...PRIVATE });
        else if (sub === "coinflip") await playCoinflipCommand(i);
        else if (sub === "game") await playArcadeCommand(i);
        else if (["dice", "slots", "blackjack", "wheel", "roulette", "plinko"].includes(sub)) await playCasinoCommand(i, sub as CasinoGame);
        else await playDuelCommand(i);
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
    const adminOnly = c.default_member_permissions != null && c.name !== "staff";
    if (adminOnly && !admin) continue;
    if (c.name === "staff" && !staff) continue;
    const list = adminOnly || c.name === "staff" ? team : player;
    const subs = ((c.options ?? []) as Opt[]).filter((o) => o.type === 1);
    if (subs.length) for (const sub of subs) list.push(`\`/${c.name} ${sub.name}\` · ${sub.description}`);
    else list.push(`\`/${c.name}\` · ${c.description}`);
  }
  const e = embed()
    .setTitle("KOBAbot commands")
    .setDescription("The panels and buttons do the same things. Type `/` and pick KOBAbot to see these in Discord.")
    .addFields({ name: "Players", value: player.join("\n").slice(0, 1024) });
  if (team.length) e.addFields({ name: "Staff and admins", value: team.join("\n").slice(0, 1024) });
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
