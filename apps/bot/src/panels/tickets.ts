import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  OverwriteType,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildTextBasedChannel,
  type ModalSubmitInteraction,
  type OverwriteResolvable,
  type StringSelectMenuInteraction,
} from "discord.js";
import { UserError, claimTicket, closeTicket, dropTicket, getTicketSettings, openTicket, prisma, setTicketChannel, ticketByChannel, ticketName } from "@kobabot/core";
import { iconText } from "../icons";
import { PRIVATE, audit, button, cid, embed, isStaff, replyError } from "../ui";

/**
 * Support tickets. A panel button (or /ticket open) asks for a topic and a subject, then KOBAbot makes a
 * private channel only the player, KOBAbot staff roles and the ticket support roles can see.
 */

type Ticket = NonNullable<Awaited<ReturnType<typeof ticketByChannel>>>;

export function buildTicketPanel() {
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("ticket")}Support`)
        .setDescription("Need help, want to report a player or have a problem with a purchase?\nPress **Open a ticket**. Only you and staff can see it."),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("tk", "open"), "Open a ticket", "ticket", ButtonStyle.Danger))],
  };
}

function subjectModal(topicIndex: number, topic: string) {
  const row = (t: TextInputBuilder) => new ActionRowBuilder<TextInputBuilder>().addComponents(t);
  return new ModalBuilder()
    .setCustomId(cid("tk", "newm", String(topicIndex)))
    .setTitle(topic.slice(0, 45))
    .addComponents(
      row(new TextInputBuilder().setCustomId("subject").setLabel("What's it about?").setStyle(TextInputStyle.Short).setMinLength(3).setMaxLength(100)),
      row(new TextInputBuilder().setCustomId("details").setLabel("Details (optional)").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1500).setPlaceholder("Gamertags, times, what you bought...")),
    );
}

/** Step 1: one topic opens the form straight away, more show a picker. */
async function startTicket(i: ButtonInteraction | ChatInputCommandInteraction) {
  const settings = await getTicketSettings(i.guildId!);
  if (!settings.enabled) throw new UserError("tickets_off", "Tickets are off on this server.");
  if (settings.topics.length === 1) return void (await i.showModal(subjectModal(0, settings.topics[0]!)));
  const menu = new StringSelectMenuBuilder()
    .setCustomId(cid("tk", "topic"))
    .setPlaceholder("Pick a topic")
    .addOptions(settings.topics.map((t, n) => ({ label: t, value: String(n) })));
  await i.reply({ embeds: [embed().setDescription("What's your ticket about?")], components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)], ...PRIVATE });
}

async function supportRoles(guildId: string) {
  const [guild, settings] = await Promise.all([prisma.guild.findUnique({ where: { id: guildId }, select: { staffRoleIds: true } }), getTicketSettings(guildId)]);
  return [...new Set([...(guild?.staffRoleIds ?? []), ...settings.supportRoleIds])];
}

const MEMBER_ALLOW = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks];

function ticketMessage(t: Ticket | Awaited<ReturnType<typeof openTicket>>, welcome: string, details: string) {
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("ticket")}${ticketName(t.number)} · ${t.topic}`)
        .setDescription([`**${t.subject}**`, details || null, "", welcome, t.claimedBy ? `\nHandled by <@${t.claimedBy}>.` : null].filter((x) => x !== null).join("\n")),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("tk", "claim", t.id), "Claim (staff)", "staff").setDisabled(!!t.claimedBy),
        button(cid("tk", "close", t.id), "Close ticket", "cross", ButtonStyle.Danger),
      ),
    ],
  };
}

/** Step 2: make the ticket and its private channel. */
async function createTicket(i: ModalSubmitInteraction, topicIndex: number) {
  const guild = i.guild!;
  const settings = await getTicketSettings(guild.id);
  const topic = settings.topics[topicIndex] ?? settings.topics[0]!;
  const ticket = await openTicket(guild.id, i.user.id, { topic, subject: i.fields.getTextInputValue("subject") });
  await i.deferReply(PRIVATE);
  const roles = (await supportRoles(guild.id)).filter((id) => guild.roles.cache.has(id));
  const overwrites: OverwriteResolvable[] = [
    { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
    { id: i.user.id, type: OverwriteType.Member, allow: MEMBER_ALLOW },
    { id: guild.members.me!.id, type: OverwriteType.Member, allow: [...MEMBER_ALLOW, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages] },
    ...roles.map((id) => ({ id, type: OverwriteType.Role, allow: MEMBER_ALLOW })),
  ];
  const parent = settings.categoryId && guild.channels.cache.get(settings.categoryId)?.type === ChannelType.GuildCategory ? settings.categoryId : undefined;
  let channel;
  try {
    channel = await guild.channels.create({ name: ticketName(ticket.number), type: ChannelType.GuildText, parent, topic: `${ticket.topic}: ${ticket.subject}`.slice(0, 1024), permissionOverwrites: overwrites, reason: `Ticket for ${i.user.tag}` });
  } catch (err) {
    await dropTicket(ticket.id);
    console.error("ticket channel:", err);
    throw new UserError("ticket_channel", "I couldn't make the ticket channel. Ask an admin to give KOBAbot the Manage Channels permission.");
  }
  await setTicketChannel(ticket.id, channel.id);
  await channel.send({
    content: [`<@${i.user.id}>`, ...roles.map((r) => `<@&${r}>`)].join(" "),
    allowedMentions: { users: [i.user.id], roles },
    ...ticketMessage(ticket, settings.welcome, i.fields.getTextInputValue("details").trim()),
  });
  await audit(guild.id, i.user.id, "ticket.open", ticketName(ticket.number), { ticketId: ticket.id, topic });
  await i.editReply({ embeds: [embed().setDescription(`Your ticket is open: <#${channel.id}>`)] });
}

/** Up to 1000 messages, oldest first, as plain text. */
async function transcript(channel: GuildTextBasedChannel) {
  const lines: string[] = [];
  let before: string | undefined;
  for (let n = 0; n < 10; n++) {
    const batch = await channel.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch?.size) break;
    for (const m of batch.values()) {
      const extra = [...m.embeds.map((e) => [e.title, e.description].filter(Boolean).join(" | ")), ...m.attachments.map((a) => a.url)].filter(Boolean);
      lines.push(`[${m.createdAt.toISOString().replace("T", " ").slice(0, 16)}] ${m.author.tag}: ${m.content}${extra.length ? ` ${extra.join(" ")}` : ""}`);
    }
    before = batch.last()!.id;
    if (batch.size < 100) break;
  }
  return lines.reverse().join("\n");
}

async function finishClose(guild: Guild, ticket: Ticket, closerId: string, channel: GuildTextBasedChannel) {
  const settings = await getTicketSettings(guild.id);
  const closed = await closeTicket(guild.id, ticket.id, closerId);
  await audit(guild.id, closerId, "ticket.close", ticketName(ticket.number), { ticketId: ticket.id });
  const log = settings.logChannelId ? await guild.channels.fetch(settings.logChannelId).catch(() => null) : null;
  const summary = embed()
    .setTitle(`${ticketName(closed.number)} closed`)
    .setDescription([`**${closed.topic}** · ${closed.subject}`, `Opened by <@${closed.openerId}> <t:${Math.floor(closed.createdAt.getTime() / 1000)}:f>`, `Closed by <@${closerId}>`, closed.claimedBy ? `Handled by <@${closed.claimedBy}>` : null].filter(Boolean).join("\n"));
  if (log?.isSendable()) {
    const text = await transcript(channel);
    await log.send({ embeds: [summary], files: [new AttachmentBuilder(Buffer.from(text || "(no messages)", "utf8"), { name: `${ticketName(closed.number)}.txt` })], allowedMentions: { parse: [] } });
    await channel.send({ embeds: [embed().setDescription("Ticket closed. This channel is deleted in 10 seconds.")] }).catch(() => {});
    setTimeout(() => void channel.delete(`Ticket closed by ${closerId}`).catch(() => {}), 10_000);
    return;
  }
  // No log channel: keep the channel as the record, but lock it and hide it from the player.
  if ("permissionOverwrites" in channel) await channel.permissionOverwrites.edit(closed.openerId, { ViewChannel: false, SendMessages: false }).catch(() => {});
  if ("setName" in channel) await channel.setName(`closed-${String(closed.number).padStart(4, "0")}`).catch(() => {});
  await channel.send({ embeds: [summary.setFooter({ text: "Set a ticket log channel in the dashboard to save transcripts and delete closed tickets." })] }).catch(() => {});
}

async function ticketHere(i: ButtonInteraction | ChatInputCommandInteraction, ticketId?: string) {
  const t = await ticketByChannel(i.guildId!, i.channelId!);
  if (!t || (ticketId && t.id !== ticketId)) throw new UserError("not_ticket", "This isn't an open ticket channel.");
  return t;
}

export async function handleTicketButton(i: ButtonInteraction, parts: string[]) {
  const [, action, id] = parts;
  const guildId = i.guildId!;
  try {
    if (action === "open") return void (await startTicket(i));
    const t = await ticketHere(i, id);
    const staff = await isStaff(guildId, i.member, i.memberPermissions) || (await supportRoles(guildId)).some((r) => i.member && "roles" in i.member && (Array.isArray(i.member.roles) ? i.member.roles.includes(r) : i.member.roles.cache.has(r)));
    if (action === "claim") {
      if (!staff) throw new UserError("staff", "Only staff can claim tickets.");
      const claimed = await claimTicket(guildId, t.id, i.user.id);
      await audit(guildId, i.user.id, "ticket.claim", ticketName(t.number), { ticketId: t.id });
      await i.update({ components: ticketMessage(claimed, "", "").components });
      return void (await i.followUp({ embeds: [embed().setDescription(`<@${i.user.id}> is handling this ticket.`)], allowedMentions: { parse: [] } }));
    }
    if (action === "close") {
      if (!staff && t.openerId !== i.user.id) throw new UserError("staff", "Only staff or the player who opened it can close this ticket.");
      return void (await i.reply({
        embeds: [embed().setDescription("Close this ticket?")],
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("tk", "closeok", t.id), "Yes, close it", "check", ButtonStyle.Danger))],
        ...PRIVATE,
      }));
    }
    if (action === "closeok") {
      if (!staff && t.openerId !== i.user.id) throw new UserError("staff", "Only staff or the player who opened it can close this ticket.");
      await i.update({ embeds: [embed().setDescription("Closing...")], components: [] });
      return void (await finishClose(i.guild!, t, i.user.id, i.channel as GuildTextBasedChannel));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleTicketSelect(i: StringSelectMenuInteraction) {
  try {
    const settings = await getTicketSettings(i.guildId!);
    const n = Number(i.values[0]);
    await i.showModal(subjectModal(n, settings.topics[n] ?? settings.topics[0]!));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleTicketModal(i: ModalSubmitInteraction, parts: string[]) {
  if (parts[1] !== "newm") return;
  try {
    await createTicket(i, Number(parts[2] ?? 0));
  } catch (err) {
    await replyError(i, err);
  }
}

/** /ticket open. */
export const supportCommand = (i: ChatInputCommandInteraction) => startTicket(i);

/** /ticket close, and /staff ticket-add | ticket-remove, used inside a ticket channel. */
export async function ticketCommand(i: ChatInputCommandInteraction, action?: "add" | "remove") {
  const sub = action ?? i.options.getSubcommand();
  const t = await ticketHere(i);
  const staff = await isStaff(i.guildId!, i.member, i.memberPermissions);
  if (sub === "close") {
    if (!staff && t.openerId !== i.user.id) throw new UserError("staff", "Only staff or the player who opened it can close this ticket.");
    await i.reply({ embeds: [embed().setDescription("Closing...")], ...PRIVATE });
    return finishClose(i.guild!, t, i.user.id, i.channel as GuildTextBasedChannel);
  }
  if (!staff) throw new UserError("staff", "Only staff can add or remove people.");
  const user = i.options.getUser("user", true);
  const channel = i.channel;
  if (!channel || !("permissionOverwrites" in channel)) throw new UserError("channel", "I can't change this channel.");
  if (sub === "add") await channel.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
  else await channel.permissionOverwrites.delete(user.id);
  await audit(i.guildId!, i.user.id, `ticket.${sub}`, ticketName(t.number), { userId: user.id });
  await i.reply({ embeds: [embed().setDescription(sub === "add" ? `${user} can now see this ticket.` : `${user} can no longer see this ticket.`)], allowedMentions: { parse: [] } });
}
