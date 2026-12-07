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
import { UserError, canUseShop, claimBag, claimDaily, getBag, getBalances, prisma } from "@kobabot/core";
import { PRIVATE, cid, embed, formatAmount, memberRoleIds, replyError } from "../ui";

/** The public player panel: one message with buttons for everything a player does. */
export function buildPlayerPanel(guildName: string) {
  return {
    embeds: [
      embed()
        .setTitle(`KOBAbot · ${guildName}`)
        .setDescription(
          "Use the buttons below. Only you see the reply.\n\n" +
            "🛒 **Shop** browse and buy\n💰 **Balance** all your currencies\n🎁 **Daily** free daily reward\n" +
            "🎒 **Bag** claim what you bought\n🔗 **Link** connect your gamertag",
        ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(cid("p", "shop")).setLabel("Shop").setEmoji("🛒").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(cid("p", "bal")).setLabel("Balance").setEmoji("💰").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(cid("p", "daily")).setLabel("Daily").setEmoji("🎁").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(cid("p", "bag")).setLabel("Bag").setEmoji("🎒").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(cid("p", "link")).setLabel("Link").setEmoji("🔗").setStyle(ButtonStyle.Secondary),
      ),
    ],
  };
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
            new ButtonBuilder()
              .setCustomId(cid("p", "claim"))
              .setLabel(`Claim ${ready} item${ready === 1 ? "" : "s"}`)
              .setStyle(ButtonStyle.Danger),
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
          .addOptions(shops.slice(0, 25).map((s) => ({ label: s.name, value: s.id, emoji: s.emoji, description: s.description.slice(0, 100) || undefined }))),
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
    await linkGamertag(i.guildId!, i.user.id, gamertag);
    await i.editReply({ embeds: [embed().setTitle("Linked").setDescription(`Your gamertag is now **${gamertag}**.`)] });
  } catch (err) {
    await replyError(i, err);
  }
}

export async function linkGamertag(guildId: string, discordId: string, gamertag: string) {
  if (!/^[\p{L}\p{N} _.\-]{2,32}$/u.test(gamertag)) {
    throw new UserError("bad_gamertag", "That doesn't look like a gamertag. Use letters, numbers, spaces, _ . or -.");
  }
  const taken = await prisma.playerLink.findFirst({
    where: { guildId, gamertag: { equals: gamertag, mode: "insensitive" }, NOT: { discordId } },
  });
  if (taken) throw new UserError("taken", "That gamertag is already linked to someone else. Ask staff if it's yours.");
  await prisma.playerLink.upsert({
    where: { guildId_discordId: { guildId, discordId } },
    create: { guildId, discordId, gamertag },
    update: { gamertag, linkedAt: new Date() },
  });
}
