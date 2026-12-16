import {
  ActionRowBuilder,
  ButtonStyle,
  type ButtonBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type Guild,
} from "discord.js";
import {
  UserError,
  cancelGiveaway,
  createGiveaway,
  createPoll,
  dueGiveaways,
  duePolls,
  endGiveaway,
  endPoll,
  parseDuration,
  pollTally,
  prisma,
  rerollGiveaway,
  roleToggle,
  splitChoices,
  toggleGiveawayEntry,
  votePoll,
} from "@kobabot/core";
import { iconText } from "../icons";
import { PRIVATE, audit, button, cid, embed, isStaff, memberRoleIds, replyError } from "../ui";

/** Giveaways, polls and role menus: messages with buttons, plus a loop that posts and ends them. */

type Giveaway = NonNullable<Awaited<ReturnType<typeof prisma.giveaway.findFirst>>>;
type Poll = NonNullable<Awaited<ReturnType<typeof prisma.poll.findFirst>>>;
type RoleMenu = NonNullable<Awaited<ReturnType<typeof prisma.roleMenu.findFirst>>>;

const ts = (d: Date, style = "R") => `<t:${Math.floor(d.getTime() / 1000)}:${style}>`;
const rows = (buttons: ButtonBuilder[]) => {
  const out: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let n = 0; n < buttons.length && out.length < 5; n += 5) out.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(n, n + 5)));
  return out;
};

async function fetchMessage(guild: Guild, channelId: string | null, messageId: string | null) {
  if (!channelId || !messageId) return null;
  const ch = await guild.channels.fetch(channelId).catch(() => null);
  if (!ch?.isTextBased()) return null;
  return ch.messages.fetch(messageId).catch(() => null);
}

// ── Giveaways ──

function giveawayMessage(g: Giveaway) {
  const open = g.status === "open";
  const lines = [
    g.details || null,
    `Hosted by <@${g.hostId}>`,
    g.requiredRoleId ? `Needs <@&${g.requiredRoleId}> to enter` : null,
    open ? `**${g.winnerCount}** winner${g.winnerCount === 1 ? "" : "s"} · ends ${ts(g.endsAt)}` : null,
    g.status === "ended" ? (g.winnerIds.length ? `**Winner${g.winnerIds.length === 1 ? "" : "s"}:** ${g.winnerIds.map((w) => `<@${w}>`).join(" ")}` : "Nobody entered, so there's no winner.") : null,
    g.status === "cancelled" ? "**Cancelled.**" : null,
  ].filter((x) => x !== null);
  return {
    embeds: [embed().setTitle(`${iconText("gem")}Giveaway: ${g.prize}`).setDescription(lines.join("\n")).setFooter({ text: `${g.entries.length} entered` })],
    components: open ? rows([button(cid("gw", "enter", g.id), `Enter (${g.entries.length})`, "gem", ButtonStyle.Danger)]) : [],
    allowedMentions: { parse: [] as never[] },
  };
}

function giveawayAdminRow(g: Giveaway) {
  return g.status === "open"
    ? rows([button(cid("gw", "end", g.id), "End now", "check"), button(cid("gw", "cancel", g.id), "Cancel", "cross", ButtonStyle.Danger)])
    : g.status === "ended"
      ? rows([button(cid("gw", "reroll", g.id), "Reroll a winner", "dice")])
      : [];
}

async function announceWinners(guild: Guild, g: Giveaway, rerolled?: string) {
  const msg = await fetchMessage(guild, g.channelId, g.messageId);
  await msg?.edit(giveawayMessage(g)).catch(() => {});
  const ch = await guild.channels.fetch(g.channelId).catch(() => null);
  if (!ch?.isSendable()) return;
  const winners = rerolled ? [rerolled] : g.winnerIds;
  const text = winners.length ? `${winners.map((w) => `<@${w}>`).join(" ")} ${rerolled ? "is the new winner" : winners.length === 1 ? "won" : "won"} **${g.prize}**! Staff will be in touch.` : `Nobody entered the **${g.prize}** giveaway.`;
  await ch.send({ content: text, allowedMentions: { users: winners }, reply: g.messageId ? { messageReference: g.messageId, failIfNotExists: false } : undefined }).catch(() => {});
}

/** /server giveaway: starts one in this channel. */
export async function giveawayCommand(i: ChatInputCommandInteraction) {
  const durationMs = parseDuration(i.options.getString("duration", true));
  if (!durationMs) throw new UserError("duration", "Write the time like 30m, 2h or 3d.");
  if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
  const g = await createGiveaway(i.guildId!, i.user.id, i.channelId!, {
    prize: i.options.getString("prize", true),
    details: i.options.getString("details") ?? "",
    winnerCount: i.options.getInteger("winners") ?? 1,
    durationMs,
    requiredRoleId: i.options.getRole("role")?.id ?? null,
  });
  const msg = await i.channel.send(giveawayMessage(g));
  const posted = await prisma.giveaway.update({ where: { id: g.id }, data: { messageId: msg.id } });
  await audit(i.guildId!, i.user.id, "giveaway.start", g.prize, { giveawayId: g.id });
  await i.reply({ embeds: [embed().setDescription(`Giveaway started. It ends ${ts(g.endsAt)}. Manage it here or in the dashboard.`)], components: giveawayAdminRow(posted), ...PRIVATE });
}

export async function handleGiveawayButton(i: ButtonInteraction, parts: string[]) {
  const [, action, id] = parts;
  const guildId = i.guildId!;
  try {
    if (action === "enter") {
      const { entered, giveaway } = await toggleGiveawayEntry(guildId, id!, i.user.id, memberRoleIds(i.member));
      await i.update(giveawayMessage(giveaway));
      return void (await i.followUp({ embeds: [embed().setDescription(entered ? `You're in the **${giveaway.prize}** giveaway. Press again to leave.` : "You left the giveaway.")], ...PRIVATE }));
    }
    if (!(await isStaff(guildId, i.member, i.memberPermissions))) throw new UserError("staff", "Only staff can manage giveaways.");
    if (action === "end") {
      const g = await endGiveaway(guildId, id!);
      await announceWinners(i.guild!, g);
      await audit(guildId, i.user.id, "giveaway.end", g.prize, { giveawayId: g.id });
      return void (await i.update({ embeds: [embed().setDescription("Giveaway ended.")], components: giveawayAdminRow(g) }));
    }
    if (action === "cancel") {
      const g = await cancelGiveaway(guildId, id!);
      if (g) await (await fetchMessage(i.guild!, g.channelId, g.messageId))?.edit(giveawayMessage(g)).catch(() => {});
      await audit(guildId, i.user.id, "giveaway.cancel", g?.prize ?? id!, { giveawayId: id });
      return void (await i.update({ embeds: [embed().setDescription("Giveaway cancelled.")], components: [] }));
    }
    if (action === "reroll") {
      const { giveaway, winnerId } = await rerollGiveaway(guildId, id!);
      await announceWinners(i.guild!, giveaway, winnerId);
      await audit(guildId, i.user.id, "giveaway.reroll", giveaway.prize, { giveawayId: giveaway.id, winnerId });
      return void (await i.reply({ embeds: [embed().setDescription(`New winner: <@${winnerId}>`)], ...PRIVATE }));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

// ── Polls ──

async function pollMessage(p: Poll) {
  const counts = await pollTally(p.id, p.choices.length);
  const total = counts.reduce((a, b) => a + b, 0);
  const open = p.status === "open";
  const lines = p.choices.map((c, n) => {
    const pct = total ? Math.round((counts[n]! / total) * 100) : 0;
    const bar = "█".repeat(Math.round(pct / 10)) + "░".repeat(10 - Math.round(pct / 10));
    return `**${n + 1}. ${c}**\n\`${bar}\` ${pct}% (${counts[n]})`;
  });
  const footer = open ? (p.endsAt ? `Ends ${ts(p.endsAt)} · one vote each, you can change it` : "One vote each, you can change it") : "**Poll closed.**";
  return {
    embeds: [embed().setTitle(`${iconText("top")}${p.question}`).setDescription([...lines, "", footer].join("\n")).setFooter({ text: `${total} vote${total === 1 ? "" : "s"}` })],
    components: open ? rows(p.choices.map((c, n) => button(cid("pl", "v", p.id, String(n)), `${n + 1}. ${c}`.slice(0, 80)))) : [],
  };
}

/** /server poll: starts one in this channel. */
export async function pollCommand(i: ChatInputCommandInteraction) {
  const raw = i.options.getString("duration");
  const durationMs = raw ? parseDuration(raw) : null;
  if (raw && !durationMs) throw new UserError("duration", "Write the time like 30m, 2h or 3d, or leave it empty.");
  if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
  const p = await createPoll(i.guildId!, i.user.id, i.channelId!, { question: i.options.getString("question", true), choices: splitChoices(i.options.getString("choices", true)), durationMs });
  const msg = await i.channel.send(await pollMessage(p));
  await prisma.poll.update({ where: { id: p.id }, data: { messageId: msg.id } });
  await audit(i.guildId!, i.user.id, "poll.start", p.question, { pollId: p.id });
  await i.reply({ embeds: [embed().setDescription("Poll posted.")], components: rows([button(cid("pl", "end", p.id), "End the poll", "check")]), ...PRIVATE });
}

export async function handlePollButton(i: ButtonInteraction, parts: string[]) {
  const [, action, id, n] = parts;
  const guildId = i.guildId!;
  try {
    if (action === "v") {
      const p = await votePoll(guildId, id!, i.user.id, Number(n));
      await i.update(await pollMessage(p));
      return void (await i.followUp({ embeds: [embed().setDescription(`You voted for **${p.choices[Number(n)]}**.`)], ...PRIVATE }));
    }
    if (action === "end") {
      if (!(await isStaff(guildId, i.member, i.memberPermissions))) throw new UserError("staff", "Only staff can end polls.");
      const p = await endPoll(guildId, id!);
      await (await fetchMessage(i.guild!, p.channelId, p.messageId))?.edit(await pollMessage(p)).catch(() => {});
      await audit(guildId, i.user.id, "poll.end", p.question, { pollId: p.id });
      return void (await i.update({ embeds: [embed().setDescription("Poll ended.")], components: [] }));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

// ── Role menus ──

function roleMenuMessage(guild: Guild, m: RoleMenu) {
  const roles = m.roleIds.map((id) => guild.roles.cache.get(id)).filter((r): r is NonNullable<typeof r> => !!r);
  const text = [m.description || "Press a button to get the role. Press it again to remove it.", m.maxPick ? `You can have up to **${m.maxPick}** of these.` : null, "", roles.map((r) => `<@&${r.id}>`).join(" ")].filter((x) => x !== null).join("\n");
  return {
    embeds: [embed().setTitle(m.name).setDescription(text)],
    components: rows(roles.map((r) => button(cid("rm", m.id, r.id), r.name.slice(0, 80)))),
    allowedMentions: { parse: [] as never[] },
  };
}

/** /roles: every role menu, just for you. */
export async function rolesCommand(i: ChatInputCommandInteraction | ButtonInteraction) {
  const menus = await prisma.roleMenu.findMany({ where: { guildId: i.guildId! }, orderBy: { name: "asc" }, take: 5 });
  if (!menus.length) throw new UserError("no_roles", "This server has no self-assign roles yet. Admins set them up in the dashboard under Roles.");
  await i.guild!.roles.fetch();
  const first = roleMenuMessage(i.guild!, menus[0]!);
  // One message, a section per menu (Discord allows 5 button rows).
  const embeds = menus.map((m) => roleMenuMessage(i.guild!, m).embeds[0]!);
  const components = menus.flatMap((m) => roleMenuMessage(i.guild!, m).components).slice(0, 5);
  await i.reply({ embeds, components, allowedMentions: first.allowedMentions, ...PRIVATE });
}

export async function handleRoleMenuButton(i: ButtonInteraction, parts: string[]) {
  const [, menuId, roleId] = parts;
  try {
    const menu = await prisma.roleMenu.findFirst({ where: { id: menuId, guildId: i.guildId! } });
    if (!menu) throw new UserError("no_menu", "This role menu was removed.");
    const member = await i.guild!.members.fetch(i.user.id);
    const change = roleToggle(menu, [...member.roles.cache.keys()], roleId!);
    if (!change.add.length && !change.remove.length) throw new UserError("no_role", "That role isn't in this menu anymore.");
    try {
      if (change.remove.length) await member.roles.remove(change.remove, "Role menu");
      if (change.add.length) await member.roles.add(change.add, "Role menu");
    } catch {
      throw new UserError("role_perm", "I can't give that role. Ask an admin to move KOBAbot's role above it.");
    }
    const said = [...change.add.map((r) => `Added <@&${r}>`), ...change.remove.map((r) => `Removed <@&${r}>`)].join("\n");
    await i.reply({ embeds: [embed().setDescription(said)], ...PRIVATE });
  } catch (err) {
    await replyError(i, err);
  }
}

/** /server post panel:roles: posts a role menu here. */
export async function postRoleMenu(i: ChatInputCommandInteraction) {
  const value = i.options.getString("menu", true);
  const menu = (await prisma.roleMenu.findFirst({ where: { guildId: i.guildId!, id: value } })) ?? (await prisma.roleMenu.findFirst({ where: { guildId: i.guildId!, name: { equals: value, mode: "insensitive" } } }));
  if (!menu) throw new UserError("no_menu", `There's no role menu called "${value}".`);
  if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
  await i.guild!.roles.fetch();
  const msg = await i.channel.send(roleMenuMessage(i.guild!, menu));
  await prisma.roleMenu.update({ where: { id: menu.id }, data: { channelId: msg.channelId, messageId: msg.id, needsPost: false } });
}

// ── Loop: post what the dashboard made, end what's due ──

export function startCommunityLoop(client: Client<true>) {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const guildIds = [...client.guilds.cache.keys()];
      for (const g of await prisma.giveaway.findMany({ where: { guildId: { in: guildIds }, status: "open", messageId: null }, take: 20 })) {
        const guild = client.guilds.cache.get(g.guildId)!;
        const ch = await guild.channels.fetch(g.channelId).catch(() => null);
        if (!ch?.isSendable()) {
          await prisma.giveaway.update({ where: { id: g.id }, data: { status: "cancelled" } });
          continue;
        }
        const msg = await ch.send(giveawayMessage(g)).catch(() => null);
        if (msg) await prisma.giveaway.update({ where: { id: g.id }, data: { messageId: msg.id } });
      }
      for (const g of await dueGiveaways()) {
        const guild = client.guilds.cache.get(g.guildId);
        if (!guild) continue;
        const ended = await endGiveaway(g.guildId, g.id).catch(() => null);
        if (ended) await announceWinners(guild, ended);
      }
      for (const p of await prisma.poll.findMany({ where: { guildId: { in: guildIds }, status: "open", messageId: null }, take: 20 })) {
        const guild = client.guilds.cache.get(p.guildId)!;
        const ch = await guild.channels.fetch(p.channelId).catch(() => null);
        const msg = ch?.isSendable() ? await ch.send(await pollMessage(p)).catch(() => null) : null;
        if (msg) await prisma.poll.update({ where: { id: p.id }, data: { messageId: msg.id } });
        else await prisma.poll.update({ where: { id: p.id }, data: { status: "ended" } });
      }
      for (const p of await duePolls()) {
        const guild = client.guilds.cache.get(p.guildId);
        if (!guild) continue;
        const ended = await endPoll(p.guildId, p.id);
        await (await fetchMessage(guild, ended.channelId, ended.messageId))?.edit(await pollMessage(ended)).catch(() => {});
      }
      for (const m of await prisma.roleMenu.findMany({ where: { guildId: { in: guildIds }, needsPost: true }, take: 20 })) {
        const guild = client.guilds.cache.get(m.guildId)!;
        await guild.roles.fetch();
        const payload = roleMenuMessage(guild, m);
        const existing = await fetchMessage(guild, m.channelId, m.messageId);
        let messageId = m.messageId;
        if (existing) await existing.edit(payload).catch(() => {});
        else {
          const ch = m.channelId ? await guild.channels.fetch(m.channelId).catch(() => null) : null;
          messageId = ch?.isSendable() ? ((await ch.send(payload).catch(() => null))?.id ?? null) : null;
        }
        await prisma.roleMenu.update({ where: { id: m.id }, data: { needsPost: false, messageId } });
      }
    } catch (err) {
      console.error("community loop:", err);
    } finally {
      running = false;
    }
  }, 15_000);
}
