import {
  ActionRowBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type ModalSubmitInteraction,
} from "discord.js";
import {
  UserError,
  activateLicense,
  answerPartnership,
  endPartnership,
  expireLicenses,
  expirePartnerships,
  getPartnerSettings,
  myLicenses,
  partnershipsFor,
  prisma,
  releaseLicense,
  requestPartnership,
  transferLicense,
} from "@kobabot/core";
import { PRIVATE, audit, button, cid, embed, linkButton } from "../ui";

/** KOBAbot license keys (/server license) and server partnerships (/server partner). */

const PLAN = { pro: "Pro", max: "Max" } as Record<string, string>;
const until = (d: Date | null) => (d ? `until <t:${Math.floor(d.getTime() / 1000)}:D>` : "lifetime");

function requireOwner(i: ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction) {
  if (i.guild?.ownerId !== i.user.id) throw new UserError("owner", "Only the server owner can do this.");
}

export async function licenseCommand(i: ChatInputCommandInteraction) {
  const action = i.options.getString("action", true);
  const key = i.options.getString("key") ?? "";
  if (action === "status") {
    const mine = await myLicenses(i.user.id);
    const names = new Map((await prisma.guild.findMany({ where: { id: { in: mine.map((l) => l.guildId!).filter(Boolean) } }, select: { id: true, name: true } })).map((g) => [g.id, g.name]));
    const g = await prisma.guild.findUnique({ where: { id: i.guildId! }, select: { plan: true, planStatus: true } });
    const lines = mine.map((l) => `\`${l.key}\` · ${PLAN[l.tier]} · ${until(l.expiresAt)} · ${l.guildId ? `on **${names.get(l.guildId) ?? l.guildId}**` : "not on a server"}`);
    return void (await i.reply({ embeds: [embed().setTitle("Licenses").setDescription(`This server: **${g?.plan === "basic" ? "Basic" : PLAN[g?.plan ?? ""] ?? g?.plan}**${g?.planStatus === "active" ? "" : g?.plan === "basic" ? "" : ` (${g?.planStatus})`}\n\n**Your keys**\n${lines.join("\n") || "None yet."}`)], ...PRIVATE }));
  }
  if (!key) throw new UserError("key", "Type the license key.");
  if (action === "activate") {
    requireOwner(i);
    const l = await activateLicense(key, i.user.id, i.guildId!);
    await audit(i.guildId!, i.user.id, "license.activate", l.key.slice(-4));
    return void (await i.reply({ embeds: [embed().setDescription(`**KOBAbot ${PLAN[l.tier]}** is on for this server, ${until(l.expiresAt)}. The key is tied to your Discord account; move it any time with \`/server license activate\` on another server you own.`)], ...PRIVATE }));
  }
  if (action === "release") {
    const l = await releaseLicense(key, i.user.id);
    await audit(i.guildId!, i.user.id, "license.release", l.key.slice(-4));
    return void (await i.reply({ embeds: [embed().setDescription("License taken off its server. It's still yours to use elsewhere.")], ...PRIVATE }));
  }
  if (action === "transfer") {
    const to = i.options.getUser("user");
    if (!to) throw new UserError("user", "Pick who gets the license.");
    if (to.bot) throw new UserError("bot", "Pick a person, not a bot.");
    const l = await transferLicense(key, i.user.id, to.id);
    await audit(i.guildId!, i.user.id, "license.transfer", to.id, { key: l.key.slice(-4) });
    return void (await i.reply({ embeds: [embed().setDescription(`License handed to <@${to.id}>. They can activate it on a server they own.`)], ...PRIVATE, allowedMentions: { parse: [] } }));
  }
}

// ── Partnerships ──

export async function partnerCommand(i: ChatInputCommandInteraction) {
  const action = i.options.getString("action", true);
  if (action === "request") {
    const modal = new ModalBuilder().setCustomId(cid("pt", "newm")).setTitle("Partnership request");
    const field = (id: string, label: string, style: TextInputStyle, opts: { required?: boolean; max?: number; placeholder?: string } = {}) =>
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(opts.required ?? true).setMaxLength(opts.max ?? 100).setPlaceholder(opts.placeholder ?? ""),
      );
    modal.addComponents(
      field("target", "Other server's ID", TextInputStyle.Short, { max: 25, placeholder: "Right-click their server icon > Copy Server ID" }),
      field("brand", "Your server or brand name", TextInputStyle.Short, { max: 60 }),
      field("pitch", "Why partner with you?", TextInputStyle.Paragraph, { max: 1000 }),
      field("invite", "Your invite link", TextInputStyle.Short, { required: false, max: 100, placeholder: "https://discord.gg/..." }),
      field("days", "How many days", TextInputStyle.Short, { required: false, max: 3, placeholder: "30" }),
    );
    return void (await i.showModal(modal));
  }
  const rows = await partnershipsFor(i.guildId!);
  const names = new Map((await prisma.guild.findMany({ where: { id: { in: rows.flatMap((r) => [r.fromGuildId, r.toGuildId]) } }, select: { id: true, name: true } })).map((g) => [g.id, g.name]));
  const lines = rows.map((r) => {
    const other = r.fromGuildId === i.guildId ? r.toGuildId : r.fromGuildId;
    const dir = r.fromGuildId === i.guildId ? "to" : "from";
    return `**${r.brand}** · ${dir} ${names.get(other) ?? other} · ${r.status}${r.status === "accepted" && r.endsAt ? ` ${until(r.endsAt)}` : ""}`;
  });
  const active = rows.filter((r) => r.status === "accepted").slice(0, 5);
  await i.reply({
    embeds: [embed().setTitle("Partnerships").setDescription(lines.join("\n").slice(0, 4000) || "No partnerships yet. Send one with `/server partner action:Request`.")],
    components: active.length ? [new ActionRowBuilder<ButtonBuilder>().addComponents(active.map((r) => button(cid("pt", "end", r.id), `End ${r.brand}`.slice(0, 80), "cross")))] : [],
    ...PRIVATE,
  });
}

export async function handlePartnerModal(i: ModalSubmitInteraction) {
  const v = (k: string) => i.fields.getTextInputValue(k);
  const guild = i.guild!;
  const p = await requestPartnership({
    fromGuildId: guild.id,
    toGuildId: v("target"),
    requesterId: i.user.id,
    brand: v("brand"),
    pitch: v("pitch"),
    inviteUrl: v("invite") || null,
    days: Number(v("days")) || 30,
    memberCount: guild.memberCount,
  });
  const card = {
    embeds: [
      embed()
        .setTitle(`Partnership request: ${p.brand}`)
        .setDescription(`${p.pitch}\n\n**Server:** ${guild.name} · ${p.memberCount} members\n**For:** ${p.days} days\n**Sent by:** <@${p.requesterId}>${p.inviteUrl ? `\n**Invite:** ${p.inviteUrl}` : ""}`),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("pt", "yes", p.id), "Accept", "check", ButtonStyle.Success), button(cid("pt", "no", p.id), "Decline", "cross", ButtonStyle.Danger))],
    allowedMentions: { parse: [] as never[] },
  };
  const delivered = await deliver(i.client, p.toGuildId, "inbox", card);
  await audit(guild.id, i.user.id, "partner.request", p.toGuildId);
  await i.reply({ embeds: [embed().setDescription(delivered ? "Request sent. You'll hear back here when they answer." : "Request saved, but I couldn't reach that server's staff. They'll see it with `/server partner`.")], ...PRIVATE });
}

/** Sends to a server's partnership inbox (or announce channel), falling back to a DM to its owner. */
async function deliver(client: Client, guildId: string, where: "inbox" | "announce", payload: Parameters<import("discord.js").TextChannel["send"]>[0]) {
  const s = await getPartnerSettings(guildId);
  const id = where === "inbox" ? (s.inboxChannelId ?? s.announceChannelId) : (s.announceChannelId ?? s.inboxChannelId);
  const ch = id ? await client.channels.fetch(id).catch(() => null) : null;
  if (ch?.isSendable()) return !!(await ch.send(payload).catch(() => null));
  const g = await client.guilds.fetch(guildId).catch(() => null);
  const owner = g ? await client.users.fetch(g.ownerId).catch(() => null) : null;
  return !!(owner && (await owner.send(payload).catch(() => null)));
}

export async function handlePartnerButton(i: ButtonInteraction, parts: string[]) {
  const [, action, id] = parts;
  if (!i.memberPermissions?.has("ManageGuild")) throw new UserError("perm", "Only admins can answer partnerships.");
  if (action === "end") {
    const p = await endPartnership(id!, i.guildId!);
    await audit(i.guildId!, i.user.id, "partner.end", p.id);
    return void (await i.reply({ embeds: [embed().setDescription(`Partnership with **${p.brand}** ended.`)], ...PRIVATE }));
  }
  const p = await answerPartnership(id!, i.guildId!, i.user.id, action === "yes");
  await audit(i.guildId!, i.user.id, `partner.${p.status}`, p.fromGuildId);
  await i.update({ components: [], embeds: [embed().setTitle(`Partnership request: ${p.brand}`).setDescription(`${p.status === "accepted" ? "Accepted" : "Declined"} by <@${i.user.id}>.`)], allowedMentions: { parse: [] } });
  const fromName = (await prisma.guild.findUnique({ where: { id: p.fromGuildId }, select: { name: true } }))?.name ?? p.brand;
  if (p.status !== "accepted") {
    await deliver(i.client, p.fromGuildId, "inbox", { embeds: [embed().setDescription(`**${i.guild!.name}** declined your partnership request.`)] });
    return;
  }
  const mine = await getPartnerSettings(i.guildId!);
  const link = (url: string | null) => (url ? [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(url, "Join", "link"))] : []);
  // Each server announces the other.
  await deliver(i.client, i.guildId!, "announce", { embeds: [embed().setTitle(`New partner: ${p.brand}`).setDescription(`${p.pitch}\n\nPartners ${until(p.endsAt)}.`)], components: link(p.inviteUrl) });
  await deliver(i.client, p.fromGuildId, "announce", { embeds: [embed().setTitle(`New partner: ${i.guild!.name}`).setDescription(`**${i.guild!.name}** accepted the partnership with **${fromName}**, ${until(p.endsAt)}.`)], components: link(mine.inviteUrl) });
}

export function startBusinessLoop(_client: Client<true>) {
  setInterval(() => {
    void expireLicenses().catch((err) => console.error("license expiry:", err));
    void expirePartnerships().catch((err) => console.error("partner expiry:", err));
  }, 300_000).unref();
}
