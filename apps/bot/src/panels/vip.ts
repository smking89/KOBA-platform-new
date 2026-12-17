import { ActionRowBuilder, ButtonStyle, StringSelectMenuBuilder, type ButtonBuilder, type ButtonInteraction, type Client, type StringSelectMenuInteraction } from "discord.js";
import {
  UserError,
  cancelUnpaidVip,
  deliverVipPurchase,
  expireVipPurchases,
  formatPrice,
  getVipSettings,
  markVipReminded,
  prisma,
  startVipPurchase,
  vipItems,
  vipPaidToDeliver,
  vipRefundsToClean,
  vipRemindersDue,
  type VipItem,
} from "@kobabot/core";
import { iconText } from "../icons";
import { PRIVATE, button, cid, embed, linkButton, replyError } from "../ui";

/**
 * VIP store (core/src/vip-store.ts). The store panel lists the owner's VIP roles; Buy gives the buyer a
 * private Stripe Checkout link. The money goes to the owner's own Stripe account, and the role is added
 * as soon as Stripe's webhook confirms the payment. customIds: kb:vip:<action>:<id>
 */

const days = (d: number) => (d > 0 ? `${d} day${d === 1 ? "" : "s"}` : "forever");

function itemLine(it: VipItem, sign: string) {
  const stock = it.stock === null ? "" : it.stock > 0 ? ` · ${it.stock} left` : " · sold out";
  return `**${it.name}** · ${formatPrice(it.priceCents, sign)} · <@&${it.roleId}> for ${days(it.days)}${stock}${it.description ? `\n${it.description}` : ""}`;
}

export async function buildVipPanel(guildId: string) {
  const [s, items] = await Promise.all([getVipSettings(guildId), vipItems(guildId)]);
  const e = embed()
    .setTitle(`${iconText("gem")}VIP store`)
    .setDescription(
      s.enabled && items.length
        ? ["Support the server and get a VIP role. Pick one below and pay with Stripe: your role is added as soon as the payment goes through.", "", ...items.map((it) => itemLine(it, s.currencySign))].join("\n")
        : "The VIP store is closed right now.",
    );
  if (!s.enabled || !items.length) return { embeds: [e], components: [] };
  return {
    embeds: [e],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("vip", "pick"))
          .setPlaceholder("Pick a VIP item")
          .addOptions(items.slice(0, 25).map((it) => ({ label: it.name.slice(0, 100), value: it.id, description: `${formatPrice(it.priceCents, s.currencySign)} · ${days(it.days)}`.slice(0, 100) }))),
      ),
    ],
  };
}

export async function handleVipSelect(i: StringSelectMenuInteraction) {
  try {
    const s = await getVipSettings(i.guildId!);
    const it = await prisma.vipItem.findFirst({ where: { id: i.values[0], guildId: i.guildId!, enabled: true } });
    if (!it || !s.enabled) throw new UserError("gone", "That item isn't for sale right now.");
    await i.reply({
      embeds: [embed().setTitle(it.name).setDescription(itemLine(it, s.currencySign))],
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("vip", "buy", it.id), `Buy for ${formatPrice(it.priceCents, s.currencySign)}`, "gem", ButtonStyle.Success))],
      ...PRIVATE,
    });
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleVipButton(i: ButtonInteraction, parts: string[]) {
  try {
    const [action, id] = [parts[1], parts[2]!];
    if (action !== "buy") throw new UserError("old", "This button is from the old VIP store. Pick the item again in the VIP store.");
    const base = process.env.WEB_URL;
    if (!base) throw new UserError("stripe", "The VIP store can't take payments right now.");
    await i.deferReply(PRIVATE);
    const { purchase, settings, url } = await startVipPurchase(i.guildId!, id, i.user.id, { base });
    await i.editReply({
      embeds: [
        embed()
          .setTitle(`${iconText("gem")}${purchase.itemName}`)
          .setDescription(
            [
              `**${formatPrice(purchase.priceCents, settings.currencySign)}** · <@&${purchase.roleId}> for ${days(purchase.days)}`,
              "",
              "Pay on Stripe with the button. The payment goes to the server owner, and your role is added within a minute of it going through.",
              "The link works for 24 hours and is only for you.",
            ].join("\n"),
          ),
      ],
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(url, `Pay ${formatPrice(purchase.priceCents, settings.currencySign)}`, "balance"))],
    });
  } catch (err) {
    await replyError(i, err);
  }
}

/** Adds the role for every purchase Stripe has confirmed. */
async function deliverPaid(client: Client) {
  for (const p of await vipPaidToDeliver()) {
    const guild = client.guilds.cache.get(p.guildId);
    if (!guild) continue;
    const member = await guild.members.fetch(p.buyerId).catch(() => null);
    if (!member) continue; // left the server: kept paid, added if they come back; staff can refund on the dashboard
    const added = await member.roles.add(p.roleId, `VIP purchase ${p.id}`).then(
      () => true,
      () => false,
    );
    if (!added) {
      console.warn(`vip: couldn't add role ${p.roleId} in ${p.guildId} (move KOBAbot's role above it)`);
      continue;
    }
    const done = await deliverVipPurchase(p.id);
    if (!done) continue;
    const ends = done.expiresAt ? ` It ends <t:${Math.floor(done.expiresAt.getTime() / 1000)}:R>.` : "";
    await member.send({ embeds: [embed().setTitle(`${iconText("gem")}Thanks for your support`).setDescription(`Your **${done.itemName}** role in **${guild.name}** is on.${ends}`)] }).catch(() => {});
  }
}

/**
 * Every 30 seconds: adds roles Stripe has confirmed. Every 10 minutes: renewal reminders, roles that ran
 * out, roles to take back after a refund, and unpaid links that ran out.
 */
export function startVipLoop(client: Client) {
  let delivering = false;
  setInterval(async () => {
    if (delivering) return;
    delivering = true;
    await deliverPaid(client).catch((e) => console.error("vip deliver:", e));
    delivering = false;
  }, 30_000);
  let running = false;
  const tick = async () => {
    await cancelUnpaidVip();
    for (const p of await vipRemindersDue()) {
      const user = await client.users.fetch(p.buyerId).catch(() => null);
      await user?.send({ embeds: [embed().setTitle(`${iconText("gem")}VIP ends soon`).setDescription(`Your **${p.itemName}** role ends <t:${Math.floor(p.expiresAt!.getTime() / 1000)}:R>. Renew it in the VIP store.`)] }).catch(() => {});
      await markVipReminded(p.id);
    }
    const gone = [...(await expireVipPurchases()), ...(await vipRefundsToClean())];
    for (const p of gone) {
      const guild = client.guilds.cache.get(p.guildId);
      const member = guild ? await guild.members.fetch(p.buyerId).catch(() => null) : null;
      // Keep the role if the member bought it again and that one is still running.
      const still = await prisma.vipPurchase.count({ where: { guildId: p.guildId, buyerId: p.buyerId, roleId: p.roleId, status: "delivered" } });
      if (member && !still) await member.roles.remove(p.roleId, `VIP ${p.status}`).catch(() => {});
      if (p.status === "refunded") await markVipReminded(p.id);
      else await member?.send({ embeds: [embed().setDescription(`Your **${p.itemName}** VIP role in **${guild?.name ?? "the server"}** has ended.`)] }).catch(() => {});
    }
  };
  setInterval(async () => {
    if (running) return;
    running = true;
    await tick().catch((e) => console.error("vip loop:", e));
    running = false;
  }, 10 * 60_000);
}
