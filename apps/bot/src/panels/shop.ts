import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type Guild,
  type StringSelectMenuInteraction,
} from "discord.js";
import { UserError, absoluteItemImageUrl, canUseShop, getItem, prisma, purchase, shopItemInclude, type ShopItemFull } from "@kobabot/core";
import { PRIVATE, cid, embed, formatAmount, memberRoleIds, priceText, replyError } from "../ui";

const NO_CATEGORY = "none";

/** The public shop panel posted in a channel: a header and a category dropdown. */
export async function buildShopPanel(shopId: string) {
  const shop = await prisma.shop.findUniqueOrThrow({
    where: { id: shopId },
    include: { categories: { orderBy: { sortOrder: "asc" } }, items: { where: { enabled: true }, select: { id: true, categoryId: true } } },
  });
  const e = embed()
    .setTitle(`${shop.emoji} ${shop.name}`)
    .setDescription(
      `${shop.description || "Pick a category to browse."}\n\nOnly you see what you browse and buy.`,
    );

  const options = shop.categories
    .filter((c) => shop.items.some((i) => i.categoryId === c.id))
    .map((c) => ({ label: c.name, value: c.id, emoji: c.emoji }));
  if (shop.items.some((i) => !i.categoryId)) options.push({ label: "Other", value: NO_CATEGORY, emoji: "📦" });

  const rows: ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>[] = [];
  if (options.length > 0) {
    rows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("shop", "cat", shop.id))
          .setPlaceholder("Choose a category")
          .addOptions(options.slice(0, 25)),
      ),
    );
  } else {
    e.addFields({ name: "Nothing for sale yet", value: "Check back soon." });
  }
  rows.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(cid("p", "bal")).setLabel("My balance").setEmoji("💰").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(cid("p", "bag")).setLabel("My bag").setEmoji("🎒").setStyle(ButtonStyle.Secondary),
    ),
  );
  return { embeds: [e], components: rows };
}

/** The private item list for one category of a shop. */
export async function buildCategoryView(shopId: string, categoryId: string) {
  const shop = await prisma.shop.findUniqueOrThrow({ where: { id: shopId } });
  const items = await prisma.shopItem.findMany({
    where: { shopId, enabled: true, categoryId: categoryId === NO_CATEGORY ? null : categoryId },
    include: shopItemInclude,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    take: 25,
  });
  const category = categoryId === NO_CATEGORY ? null : await prisma.shopCategory.findUnique({ where: { id: categoryId } });
  const e = embed().setTitle(`${shop.emoji} ${shop.name} · ${category ? `${category.emoji} ${category.name}` : "Other"}`);
  if (items.length === 0) e.setDescription("Nothing here right now.");
  for (const item of items) {
    e.addFields({ name: item.name, value: itemLine(item), inline: false });
  }
  const components =
    items.length > 0
      ? [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(cid("shop", "item"))
              .setPlaceholder("Choose an item to buy")
              .addOptions(
                items.map((i) => ({
                  label: i.name.slice(0, 100),
                  value: i.id,
                  description: priceText(i.prices).slice(0, 100),
                })),
              ),
          ),
        ]
      : [];
  return { embeds: [e], components };
}

function itemLine(item: ShopItemFull): string {
  const parts = [priceText(item.prices)];
  if (item.stock != null) parts.push(item.stock > 0 ? `${item.stock} left` : "Sold out");
  if (item.gameItems.length > 0) {
    parts.push(
      item.gameItems.map((g) => `${formatAmount(g.quantity)}× ${getItem(g.shortname)?.name ?? g.shortname}`).join(", "),
    );
  }
  if (item.description) parts.push(item.description);
  return parts.join("\n").slice(0, 1024);
}

/** Item detail with one Buy button per currency it can be bought with. */
async function buildItemView(itemId: string) {
  const item = await prisma.shopItem.findUniqueOrThrow({ where: { id: itemId }, include: shopItemInclude });
  const e = embed().setTitle(item.name).setDescription(itemLine(item));
  const first = item.gameItems[0]?.shortname;
  const picture = item.imageUrl ?? (first ? absoluteItemImageUrl(first, null, process.env.WEB_URL) : null);
  if (picture) e.setThumbnail(picture);
  const buttons = item.prices.slice(0, 4).map((p) =>
    new ButtonBuilder()
      .setCustomId(cid("buy", item.id, p.currencyId))
      .setLabel(`Buy for ${formatAmount(p.amount)} ${p.currency.name}`.slice(0, 80))
      .setEmoji(p.currency.emoji)
      .setStyle(ButtonStyle.Danger),
  );
  return { embeds: [e], components: buttons.length ? [new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)] : [] };
}

export async function handleShopSelect(i: StringSelectMenuInteraction, parts: string[]) {
  const [, kind, shopId] = parts;
  try {
    if (kind === "cat" && shopId) {
      const shop = await prisma.shop.findUniqueOrThrow({ where: { id: shopId } });
      if (!canUseShop(shop, memberRoleIds(i.member))) {
        await i.reply({ embeds: [embed().setDescription("You don't have access to this shop.")], ...PRIVATE });
        return;
      }
      await i.reply({ ...(await buildCategoryView(shopId, i.values[0]!)), ...PRIVATE });
    } else if (kind === "item") {
      await i.update(await buildItemView(i.values[0]!));
    } else if (kind === "pick") {
      // From the player panel: which shop to open.
      const shop = await prisma.shop.findUniqueOrThrow({ where: { id: i.values[0]! } });
      if (!canUseShop(shop, memberRoleIds(i.member))) throw new UserError("no_access", "You don't have access to this shop.");
      const panel = await buildShopPanel(shop.id);
      await i.update({ embeds: panel.embeds, components: panel.components.slice(0, 1) });
    }
  } catch (err) {
    await replyError(i, err);
  }
}

/** Buy button: ask to confirm first. */
export async function handleBuy(i: ButtonInteraction, parts: string[]) {
  const [, itemId, currencyId] = parts;
  try {
    const item = await prisma.shopItem.findUniqueOrThrow({ where: { id: itemId }, include: shopItemInclude });
    const price = item.prices.find((p) => p.currencyId === currencyId);
    if (!price) throw new UserError("no_price", "That price was removed. Pick the item again.");
    await i.update({
      embeds: [
        embed()
          .setTitle("Confirm purchase")
          .setDescription(`Buy **${item.name}** for ${price.currency.emoji} **${formatAmount(price.amount)} ${price.currency.name}**?`),
      ],
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(cid("buyok", item.id, price.currencyId)).setLabel("Confirm").setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId(cid("buyno", item.id)).setLabel("Cancel").setStyle(ButtonStyle.Secondary),
        ),
      ],
    });
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleBuyConfirm(i: ButtonInteraction, parts: string[], guild: Guild) {
  const [, itemId, currencyId] = parts;
  await i.deferUpdate();
  try {
    const res = await purchase({
      shopItemId: itemId!,
      currencyId: currencyId!,
      buyer: { discordId: i.user.id, roleIds: memberRoleIds(i.member) },
    });
    let roleNote = "";
    if (res.item.grantRoleId) {
      try {
        const member = await guild.members.fetch(i.user.id);
        await member.roles.add(res.item.grantRoleId, `Bought ${res.item.name}`);
        roleNote = `\nYou got the <@&${res.item.grantRoleId}> role.`;
      } catch {
        roleNote = "\nThe role couldn't be added. Staff have been told.";
      }
    }
    const where =
      res.purchase.status === "IN_BAG"
        ? "It's in your bag. Press **My bag** and **Claim** when you're online."
        : res.purchase.status === "QUEUED"
          ? "It's on its way to you in-game."
          : "Done.";
    const currency = res.item.prices.find((p) => p.currencyId === currencyId)?.currency;
    await i.editReply({
      embeds: [
        embed()
          .setTitle(`Bought ${res.item.name}`)
          .setDescription(
            `${where}${roleNote}\n\nBalance: ${currency?.emoji ?? ""} ${formatAmount(res.balance)} ${currency?.name ?? ""}`,
          ),
      ],
      components: [],
    });
    await logPurchase(guild, res.item.shopId, i.user.id, res.item.name, res.purchase.price, currency?.name ?? "");
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleBuyCancel(i: ButtonInteraction, parts: string[]) {
  const [, itemId] = parts;
  await i.update(await buildItemView(itemId!)).catch((err) => replyError(i, err));
}

async function logPurchase(guild: Guild, shopId: string, userId: string, item: string, price: number, currency: string) {
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop?.logChannelId) return;
  const channel = await guild.channels.fetch(shop.logChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  await channel
    .send({ embeds: [embed().setDescription(`<@${userId}> bought **${item}** for ${formatAmount(price)} ${currency} in ${shop.name}`)] })
    .catch(() => {});
}
