import {
  ActionRowBuilder,
  ButtonStyle,
  ChannelType,
  OverwriteType,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  type ButtonBuilder,
  type ButtonInteraction,
  type Client,
  type OverwriteResolvable,
  type StringSelectMenuInteraction,
} from "discord.js";
import {
  UserError,
  cancelVipPurchase,
  deliverVipPurchase,
  expireVipPurchases,
  formatPrice,
  getTicketSettings,
  getVipSettings,
  markVipReminded,
  payLink,
  prisma,
  setVipChannel,
  startVipPurchase,
  vipItems,
  vipRefundsToClean,
  vipRemindersDue,
  type VipItem,
} from "@kobabot/core";
import { iconText } from "../icons";
import { PRIVATE, button, cid, embed, isStaff, linkButton, replyError } from "../ui";

/**
 * VIP store (core/src/vip-store.ts). The store panel lists the owner's VIP roles; Buy opens a private
 * receipt channel with the owner's own pay link. Staff check the payment and press Deliver.
 * KOBA never sees the money. customIds: kb:vip:<action>:<id>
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
        ? ["Support the server and get a VIP role. Pick one below: you get a private receipt channel with the payment link, and staff deliver once it's paid.", "", ...items.map((it) => itemLine(it, s.currencySign))].join("\n")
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

function receipt(p: { id: string; itemName: string; priceCents: number; roleId: string; days: number; buyerId: string; status: string }, sign: string, note: string, url: string | null) {
  const open = p.status === "pending";
  const rows = [];
  if (open) {
    const r = new ActionRowBuilder<ButtonBuilder>();
    if (url) r.addComponents(linkButton(url, `Pay ${formatPrice(p.priceCents, sign)}`, "balance"));
    r.addComponents(button(cid("vip", "ok", p.id), "Deliver (staff)", "check", ButtonStyle.Success), button(cid("vip", "no", p.id), "Cancel", "cross", ButtonStyle.Danger));
    rows.push(r);
  } else rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("vip", "close", p.id), "Close channel", "cross")));
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("gem")}VIP purchase · ${p.itemName}`)
        .setDescription(
          [
            `Buyer: <@${p.buyerId}>`,
            `Price: **${formatPrice(p.priceCents, sign)}** · <@&${p.roleId}> for ${days(p.days)}`,
            "",
            open ? note : p.status === "delivered" ? `${iconText("check")}Delivered. Enjoy!` : `This purchase was ${p.status}.`,
            open ? "\nKOBAbot never handles the money: the payment goes straight to the server owner." : "",
          ].join("\n"),
        ),
    ],
    components: rows,
  };
}

export async function handleVipButton(i: ButtonInteraction, parts: string[]) {
  try {
    const guild = i.guild!;
    const [action, id] = [parts[1], parts[2]!];
    if (action === "buy") {
      const { purchase, settings, existing } = await startVipPurchase(guild.id, id, i.user.id);
      if (existing && purchase.channelId && guild.channels.cache.has(purchase.channelId)) {
        return void (await i.reply({ embeds: [embed().setDescription(`You already started this purchase: <#${purchase.channelId}>`)], ...PRIVATE }));
      }
      await i.deferReply(PRIVATE);
      const ticket = await getTicketSettings(guild.id);
      const staff = (await prisma.guild.findUnique({ where: { id: guild.id }, select: { staffRoleIds: true } }))?.staffRoleIds ?? [];
      const roles = [...new Set([...staff, ...ticket.supportRoleIds])].filter((r) => guild.roles.cache.has(r));
      const allow = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks];
      const overwrites: OverwriteResolvable[] = [
        { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
        { id: i.user.id, type: OverwriteType.Member, allow },
        { id: guild.members.me!.id, type: OverwriteType.Member, allow: [...allow, PermissionFlagsBits.ManageChannels] },
        ...roles.map((r) => ({ id: r, type: OverwriteType.Role, allow })),
      ];
      const parent = ticket.categoryId && guild.channels.cache.get(ticket.categoryId)?.type === ChannelType.GuildCategory ? ticket.categoryId : undefined;
      const name = `vip-${i.user.username.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}`;
      const channel = await guild.channels.create({ name, type: ChannelType.GuildText, parent, permissionOverwrites: overwrites, reason: `VIP purchase ${purchase.id}` }).catch(async () => {
        await prisma.vipPurchase.update({ where: { id: purchase.id }, data: { status: "cancelled" } });
        throw new UserError("channel", "I couldn't make your receipt channel. Ask an admin to give KOBAbot Manage Channels.");
      });
      await setVipChannel(purchase.id, channel.id);
      await channel.send({ content: [`<@${i.user.id}>`, ...roles.map((r) => `<@&${r}>`)].join(" "), allowedMentions: { users: [i.user.id], roles }, ...receipt(purchase, settings.currencySign, settings.payNote, payLink(settings, purchase.priceCents)) });
      return void (await i.editReply({ embeds: [embed().setDescription(`Your receipt is ready: <#${channel.id}>`)] }));
    }
    const p = await prisma.vipPurchase.findFirst({ where: { id, guildId: guild.id } });
    if (!p) throw new UserError("gone", "That purchase is gone.");
    const s = await getVipSettings(guild.id);
    const staff = await isStaff(guild.id, i.member, i.memberPermissions);
    if (action === "ok") {
      if (!staff) throw new UserError("staff", "Only staff can deliver, once they've checked the payment.");
      const done = await deliverVipPurchase(guild.id, id, i.user.id);
      const member = await guild.members.fetch(done.buyerId).catch(() => null);
      const added = member ? await member.roles.add(done.roleId, `VIP purchase ${done.id}`).then(() => true, () => false) : false;
      await i.update(receipt(done, s.currencySign, s.payNote, null));
      if (!added) await i.followUp({ embeds: [embed().setDescription(`${iconText("warning")}Marked delivered, but I couldn't add <@&${done.roleId}>. Move KOBAbot's role above it, then add it by hand.`)], ...PRIVATE });
      return;
    }
    if (action === "no") {
      if (!staff && i.user.id !== p.buyerId) throw new UserError("not_yours", "Only the buyer or staff can cancel this.");
      await cancelVipPurchase(guild.id, id, i.user.id);
      return void (await i.update(receipt({ ...p, status: "cancelled" }, s.currencySign, s.payNote, null)));
    }
    if (action === "close") {
      if (!staff && i.user.id !== p.buyerId) throw new UserError("not_yours", "Only the buyer or staff can close this.");
      await i.reply({ embeds: [embed().setDescription("Closing this channel in 5 seconds.")] });
      setTimeout(() => void i.channel?.delete?.(`VIP receipt closed by ${i.user.id}`).catch(() => {}), 5_000);
    }
  } catch (err) {
    await replyError(i, err);
  }
}

/** Every 10 minutes: renewal reminders, roles that ran out, and roles to take back after a refund. */
export function startVipLoop(client: Client) {
  let running = false;
  const tick = async () => {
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
