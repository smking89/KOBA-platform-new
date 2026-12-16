import { rolesCommand } from "./community";
import { playerNetworkView } from "./network";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { UserError, canUseShop, checkGamertagClaim, claimBag, claimDaily, getBag, getBalances, gridRef, leaderboard, leaderboardRank, myStrikes, notify, playerOrps, prisma, removeOrp, strikeLabel } from "@kobabot/core";
import { icon, iconText, type IconName } from "../icons";
import { buildGamesPanel } from "./games";
import { playerHubRow } from "./hub-menu";
import { PRIVATE, button, cid, embed, formatAmount, linkButton, memberRoleIds, replyError } from "../ui";

/** The public player panel: one message with buttons for everything a player does. */
export function buildPlayerPanel(guildName: string) {
  const line = (name: IconName, title: string, text: string) => `${iconText(name)}**${title}** ${text}`;
  return {
    embeds: [
      embed()
        .setTitle(`KOBAbot · ${guildName}`)
        .setDescription(
          [
            "Use the buttons below. Only you see the reply.",
            "",
            line("shop", "Shop", "browse and buy"),
            line("balance", "Balance", "all your currencies"),
            line("daily", "Daily", "free daily reward"),
            line("bag", "Bag", "claim what you bought"),
            line("link", "Link", "connect your gamertag"),
            line("top", "Top", "leaderboards"),
            line("games", "Games", "coin flip, duels and more"),
            line("server", "ORP", "protect your base while you're offline"),
            line("warning", "My strikes", "see strikes and appeal them"),
            line("lfg", "LFG", "find people to play with"),
            line("ticket", "Support", "open a private ticket with staff"),
            line("player", "Roles", "pick pings, platform and more"),
            line("top", "Battle pass", "your tier, rewards and badges"),
            line("balance", "Network", "coins shared with partner servers"),
          ].join("\n"),
        ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("p", "shop"), "Shop", "shop", ButtonStyle.Danger),
        button(cid("p", "bal"), "Balance", "balance"),
        button(cid("p", "daily"), "Daily", "daily"),
        button(cid("p", "bag"), "Bag", "bag"),
        button(cid("p", "link"), "Link", "link"),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("p", "top"), "Top players", "top"), button(cid("p", "games"), "Games", "games"), button(cid("p", "orp"), "Base protection", "server"), button(cid("p", "strikes"), "My strikes", "warning"), button(cid("lfg", "browse"), "LFG", "lfg")),
      new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("tk", "open"), "Support", "ticket"), button(cid("p", "roles"), "Roles", "player"), button(cid("bp", "open"), "Battle pass", "top"), button(cid("p", "network"), "Network", "balance")),
      playerHubRow(),
    ],
  };
}

/** Leaderboard: the first currency, with a dropdown to switch. */
export async function leaderboardView(guildId: string, userId: string, currencyId?: string) {
  const currencies = await prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  if (currencies.length === 0) return { embeds: [embed().setDescription("This server has no currencies yet.")], components: [] };
  const currency = currencies.find((c) => c.id === currencyId) ?? currencies[0]!;
  const [top, rank] = await Promise.all([leaderboard(currency.id, 10), leaderboardRank(currency.id, userId)]);
  const medal = (n: number) => (n <= 3 ? `**#${n}**` : `#${n}`);
  const e = embed()
    .setTitle(`${iconText("top")}Top ${currency.name}`)
    .setDescription(
      top.length === 0
        ? "Nobody has any yet."
        : top.map((w, n) => `${medal(n + 1)} <@${w.discordId}> · ${currency.emoji} ${formatAmount(w.balance)}`).join("\n"),
    )
    .addFields({ name: "You", value: rank ? `#${rank}` : "Not ranked yet" });
  const components =
    currencies.length > 1
      ? [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(cid("top"))
              .setPlaceholder("Switch currency")
              .addOptions(currencies.slice(0, 25).map((c) => ({ label: c.name, value: c.id, default: c.id === currency.id, ...(c.emoji ? { emoji: c.emoji } : {}) }))),
          ),
        ]
      : [];
  return { embeds: [e], components, allowedMentions: { parse: [] } };
}

export async function handleTopSelect(i: StringSelectMenuInteraction) {
  try {
    await i.deferUpdate();
    await i.editReply(await leaderboardView(i.guildId!, i.user.id, i.values[0]));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function balanceView(guildId: string, userId: string) {
  const balances = await getBalances(guildId, userId);
  const e = embed().setTitle("Your balance");
  if (balances.length === 0) e.setDescription("This server has no currencies yet.");
  else e.setDescription(balances.map((b) => `${b.currency.emoji} **${formatAmount(b.balance)}** ${b.currency.name}`).join("\n"));
  return { embeds: [e] };
}

export async function dailyView(guildId: string, userId: string) {
  const { paid, waiting, full } = await claimDaily(guildId, userId);
  const lines = [
    ...paid.map((p) => `${p.currency.emoji} +${formatAmount(p.amount)} ${p.currency.name} (now ${formatAmount(p.balance)})`),
    ...waiting.map((w) => `${w.currency.emoji} ${w.currency.name}: ready <t:${Math.floor(w.readyAt.getTime() / 1000)}:R>`),
    ...full.map((c) => `${c.emoji} ${c.name}: you're at the max balance`),
  ];
  return {
    embeds: [
      embed()
        .setTitle(paid.length ? "Daily reward claimed" : "Daily reward")
        .setDescription(lines.join("\n") || "This server has no daily rewards set up."),
    ],
  };
}

export async function bagView(guildId: string, userId: string) {
  const bag = await getBag(guildId, userId);
  const label = { IN_BAG: "ready to claim", QUEUED: "on its way", FAILED: "delivery failed, ask staff" } as const;
  const e = embed().setTitle("Your bag");
  e.setDescription(
    bag.length === 0
      ? "Your bag is empty."
      : bag.map((p) => `• **${p.shopItem.name}** · ${label[p.status as keyof typeof label] ?? p.status}`).join("\n").slice(0, 4000),
  );
  const ready = bag.filter((p) => p.status === "IN_BAG").length;
  const components =
    ready > 0
      ? [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            button(cid("p", "claim"), `Claim ${ready} item${ready === 1 ? "" : "s"}`, "check", ButtonStyle.Danger),
          ),
        ]
      : [];
  return { embeds: [e], components };
}

function linkModal() {
  return new ModalBuilder()
    .setCustomId(cid("link"))
    .setTitle("Link your gamertag")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("gamertag")
          .setLabel("Your Xbox or PlayStation name")
          .setStyle(TextInputStyle.Short)
          .setMinLength(2)
          .setMaxLength(32)
          .setRequired(true),
      ),
    );
}

export async function handlePlayerButton(i: ButtonInteraction, parts: string[]) {
  const action = parts[1];
  const guildId = i.guildId!;
  try {
    if (action === "link") {
      await i.showModal(linkModal());
      return;
    }
    if (action === "roles") return void (await rolesCommand(i));
    if (action === "network") return void (await i.reply({ ...(await playerNetworkView(i.guildId!, i.user.id)), ...PRIVATE }));
    if (action === "claim") {
      await i.deferUpdate();
      await claimFlow(i, guildId);
      return;
    }
    await i.deferReply(PRIVATE);
    if (action === "bal") await i.editReply(await balanceView(guildId, i.user.id));
    else if (action === "daily") await i.editReply(await dailyView(guildId, i.user.id));
    else if (action === "bag") await i.editReply(await bagView(guildId, i.user.id));
    else if (action === "shop") await i.editReply(await shopPicker(guildId, memberRoleIds(i.member)));
    else if (action === "top") await i.editReply(await leaderboardView(guildId, i.user.id));
    else if (action === "games") await i.editReply(buildGamesPanel());
    else if (action === "orp") await i.editReply(await orpView(guildId, i.user.id));
    else if (action === "strikes") await i.editReply(await strikesView(guildId, i.user.id));
    else if (action === "orpoff") {
      const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: i.user.id } } });
      const zone = parts[2] ? await prisma.orpZone.findFirst({ where: { id: parts[2], server: { guildId } } }) : null;
      if (!link || !zone) throw new UserError("no_orp", "That ORP is already gone.");
      await removeOrp(zone.id, { ownerKey: link.gamertag });
      await i.editReply(await orpView(guildId, i.user.id));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function shopPicker(guildId: string, roleIds: string[]) {
  const shops = (await prisma.shop.findMany({ where: { guildId, enabled: true }, orderBy: { sortOrder: "asc" } })).filter(
    (s) => canUseShop(s, roleIds),
  );
  if (shops.length === 0) return { embeds: [embed().setDescription("There are no shops you can use yet.")] };
  return {
    embeds: [embed().setTitle("Shops").setDescription("Pick a shop.")],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("shop", "pick"))
          .setPlaceholder("Choose a shop")
          .addOptions(
            shops.slice(0, 25).map((s) => {
              const fallback = icon("shop");
              const emoji = s.emoji || fallback;
              return { label: s.name, value: s.id, description: s.description.slice(0, 100) || undefined, ...(emoji ? { emoji } : {}) };
            }),
          ),
      ),
    ],
  };
}

/** Claim: if the guild has one server, deliver there; otherwise ask which server. */
async function claimFlow(i: ButtonInteraction, guildId: string) {
  const servers = await prisma.gameServer.findMany({ where: { guildId, enabled: true }, orderBy: { name: "asc" } });
  if (servers.length === 0) throw new UserError("no_server", "No game server is connected yet. Ask staff.");
  if (servers.length === 1) {
    const n = await claimBag(guildId, i.user.id, servers[0]!.id);
    await i.editReply({
      embeds: [embed().setTitle("Claimed").setDescription(`${n} item${n === 1 ? " is" : "s are"} on the way to ${servers[0]!.name}. Stay online.`)],
      components: [],
    });
    return;
  }
  await i.editReply({
    embeds: [embed().setTitle("Which server?").setDescription("Pick the server you're playing on.")],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("claim"))
          .setPlaceholder("Choose a server")
          .addOptions(servers.slice(0, 25).map((s) => ({ label: s.name, value: s.id }))),
      ),
    ],
  });
}

export async function handleClaimSelect(i: StringSelectMenuInteraction) {
  try {
    await i.deferUpdate();
    const server = await prisma.gameServer.findUniqueOrThrow({ where: { id: i.values[0]! } });
    const n = await claimBag(i.guildId!, i.user.id, server.id);
    await i.editReply({
      embeds: [embed().setTitle("Claimed").setDescription(`${n} item${n === 1 ? " is" : "s are"} on the way to ${server.name}. Stay online.`)],
      components: [],
    });
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleLinkSubmit(i: ModalSubmitInteraction) {
  const gamertag = i.fields.getTextInputValue("gamertag").trim();
  try {
    await i.deferReply(PRIVATE);
    const saved = await linkGamertag(i.guildId!, i.user.id, gamertag);
    await giveLinkRole(i);
    await i.editReply({ embeds: [embed().setTitle("Linked").setDescription(`Your gamertag is now **${saved}**.`)] });
  } catch (err) {
    await replyError(i, err);
  }
}

export async function linkGamertag(guildId: string, discordId: string, gamertag: string) {
  if (!/^[\p{L}\p{N} _.\-]{2,32}$/u.test(gamertag)) {
    throw new UserError("bad_gamertag", "That doesn't look like a gamertag. Use letters, numbers, spaces, _ . or -.");
  }
  // An Xbox-linked gamertag is proven: it must match the player's own Xbox, and nobody else can take it.
  ({ gamertag } = await checkGamertagClaim(guildId, discordId, gamertag));
  const taken = await prisma.playerLink.findFirst({
    where: { guildId, gamertag: { equals: gamertag, mode: "insensitive" }, NOT: { discordId } },
  });
  if (taken) throw new UserError("taken", "That gamertag is already linked to someone else. Ask staff if it's yours.");
  await prisma.playerLink.upsert({
    where: { guildId_discordId: { guildId, discordId } },
    create: { guildId, discordId, gamertag },
    update: { gamertag, linkedAt: new Date() },
  });
  await notify(guildId, "link.linked", { PlayerName: gamertag, DiscordName: `<@${discordId}>` }).catch((err) => console.warn("link message:", err));
  return gamertag;
}

/** ORP for a player: their zones on each server, a way to switch them off, and the map picker link. */
export async function orpView(guildId: string, discordId: string) {
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!link) return { embeds: [embed().setTitle("Base protection").setDescription("Link your gamertag first with the Link button.")], components: [] };
  const servers = await prisma.gameServer.findMany({ where: { guildId, enabled: true, orp: { enabled: true } }, include: { orp: true } });
  if (!servers.length) return { embeds: [embed().setTitle("Base protection").setDescription("ORP isn't switched on for any server here.")], components: [] };
  const lines: string[] = [];
  const off: ButtonBuilder[] = [];
  for (const s of servers) {
    const zones = await playerOrps(s.id, link.gamertag);
    if (!zones.length) lines.push(`**${s.name}** · no ORP yet`);
    for (const z of zones) {
      const state = z.state === "protected" ? "Protected (everyone offline)" : z.state === "pending" ? `Starts <t:${Math.floor(z.activeAt.getTime() / 1000)}:R>` : "Not protected (someone is online)";
      lines.push(`**${s.name}** · base at ${gridRef(z.x, z.z, s.mapWorldSize)} · ${state}\nPlayers: ${z.members.join(", ")}`);
      if (z.ownerKey === link.gamertag.toLowerCase() && s.orp?.playersCanDelete && off.length < 4) off.push(button(cid("p", "orpoff", z.id), `Turn off on ${s.name}`.slice(0, 80), "cross", ButtonStyle.Danger));
    }
  }
  const base = process.env.WEB_URL?.replace(/\/+$/, "");
  const row = new ActionRowBuilder<ButtonBuilder>();
  if (base) row.addComponents(linkButton(`${base}/me/${guildId}/orp`, "Set up on the map", "server"));
  row.addComponents(...off);
  return {
    embeds: [
      embed()
        .setTitle("Base protection (ORP)")
        .setDescription([...lines, "", "Pick your base on the map and add your teammates. When all of you are offline, your base can't be raided."].join("\n")),
    ],
    components: row.components.length ? [row] : [],
  };
}

/** Gives the guild's link role (if set) after a member links. Missing permissions are ignored. */
export async function giveLinkRole(i: { guildId: string | null; guild: import("discord.js").Guild | null; user: { id: string } }) {
  if (!i.guildId || !i.guild) return;
  const g = await prisma.guild.findUnique({ where: { id: i.guildId }, select: { linkRoleId: true } });
  if (!g?.linkRoleId) return;
  try {
    const member = await i.guild.members.fetch(i.user.id);
    if (!member.roles.cache.has(g.linkRoleId)) await member.roles.add(g.linkRoleId, "Linked gamertag");
  } catch (e) {
    console.warn(`Could not give link role in ${i.guildId}`, e);
  }
}

/** The player's strikes here, with a link to appeal on the website. */
async function strikesView(guildId: string, discordId: string) {
  const strikes = await myStrikes(guildId, discordId);
  const now = new Date();
  const counting = strikes.filter((s) => s.status === "active" && (!s.expiresAt || s.expiresAt > now));
  const lines = counting.length
    ? counting.map((s) => `**${strikeLabel(s.level)}** · <t:${Math.floor(s.createdAt.getTime() / 1000)}:d> · ${s.reason.slice(0, 150)}${s.appealStatus === "pending" ? " · appeal waiting" : ""}`)
    : ["You have no strikes that count right now."];
  const base = process.env.WEB_URL?.replace(/\/+$/, "");
  return {
    embeds: [embed().setTitle(`${iconText("warning")}My strikes (${counting.length} of 3)`).setDescription([...lines, "", "First strike is a warning, second a strike, third a ban here."].join("\n"))],
    components: base ? [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(`${base}/me/${guildId}/strikes`, "See proof or appeal", "warning"))] : [],
  };
}
