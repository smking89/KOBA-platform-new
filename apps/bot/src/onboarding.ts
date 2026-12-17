import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonStyle,
  ChannelType,
  Events,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonBuilder,
  type ButtonInteraction,
  type Client,
  type Guild,
  type GuildMember,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type PartialGuildMember,
  type VoiceState,
} from "discord.js";
import {
  answerChallenge,
  fillWelcome,
  getOnboarding,
  inviteCount,
  inviteStats,
  parseTimeRoles,
  platformRoles,
  PLATFORMS,
  prisma,
  recordInviteJoin,
  recordInviteLeave,
  renderCaptcha,
  renderWelcomeCard,
  startChallenge,
  usedInvite,
} from "@kobabot/core";
import { iconText } from "./icons";
import { PRIVATE, button, cid, embed, replyError } from "./ui";
import { linkInGuild } from "./identity";

/**
 * Onboarding (ASTRObot parity): welcome and leave messages with the welcome card, auto roles,
 * captcha verification, time roles, join-to-create voice channels and invite tracking.
 * Settings live in the dashboard (Onboarding page).
 */

type InviteSnap = Map<string, { uses: number; inviterId: string | null }>;
const invites = new Map<string, InviteSnap>();

async function snapInvites(guild: Guild): Promise<InviteSnap | null> {
  try {
    const list = await guild.invites.fetch();
    return new Map(list.map((inv) => [inv.code, { uses: inv.uses ?? 0, inviterId: inv.inviterId ?? null }]));
  } catch {
    return null; // Needs Manage Server.
  }
}

async function fetchImage(url: string | null | undefined): Promise<Buffer | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

async function sendTo(guild: Guild, channelId: string | null, payload: Parameters<import("discord.js").TextChannel["send"]>[0]) {
  if (!channelId) return;
  const ch = await guild.channels.fetch(channelId).catch(() => null);
  if (ch?.isSendable()) await ch.send(payload).catch((err) => console.warn(`[onboarding] can't post in ${channelId}:`, err?.message ?? err));
}

async function onJoin(member: GuildMember) {
  const guild = member.guild;
  // Invite tracking runs for every server; it costs one invite fetch per join.
  const before = invites.get(guild.id);
  const after = await snapInvites(guild);
  if (after) invites.set(guild.id, after);
  const used = before && after ? usedInvite(before, after) : null;
  if (!member.user.bot) await recordInviteJoin(guild.id, member.id, used?.inviterId ?? null, used?.code ?? null).catch(() => {});

  // A player verified on KOBA (any app) is linked here straight away: no /link needed.
  if (!member.user.bot) await linkInGuild(guild, member.id).catch((err) => console.warn("[onboarding] identity link:", err?.message ?? err));

  const s = await prisma.onboardingSettings.findUnique({ where: { guildId: guild.id } });
  if (!s || member.user.bot) return;

  if (s.autoRoleIds.length) {
    const give = () => member.roles.add(s.autoRoleIds, "KOBAbot auto roles").catch((err) => console.warn("[onboarding] auto roles:", err?.message ?? err));
    if (s.autoRoleDelaySec > 0) setTimeout(() => void give(), s.autoRoleDelaySec * 1000);
    else await give();
  }

  const inviterId = used?.inviterId ?? null;
  const vars = {
    userId: member.id,
    username: member.displayName,
    server: guild.name,
    memberCount: guild.memberCount,
    inviterId,
    inviteCount: inviterId ? await inviteCount(guild.id, inviterId) : 0,
  };

  if (s.welcomeOn && s.welcomeChannelId) {
    const files: AttachmentBuilder[] = [];
    if (s.welcomeCard) {
      const inviter = inviterId && s.cardShowInviter ? await guild.members.fetch(inviterId).catch(() => null) : null;
      const png = await renderWelcomeCard({
        preset: s.cardPreset,
        greeting: fillWelcome(s.cardGreeting, vars).replace(/<@\d+>/g, member.displayName),
        username: member.displayName,
        memberCount: guild.memberCount,
        inviterName: inviter?.displayName ?? null,
        avatar: await fetchImage(member.displayAvatarURL({ extension: "png", size: 256 })),
        logo: await fetchImage(guild.iconURL({ extension: "png", size: 256 })),
      }).catch((err) => (console.warn("[onboarding] card:", err), null));
      if (png) files.push(new AttachmentBuilder(png, { name: "welcome.png" }));
    }
    await sendTo(guild, s.welcomeChannelId, { content: fillWelcome(s.welcomeMessage, vars), files, allowedMentions: { users: [member.id] } });
  }
  if (s.welcomeDm) {
    await member.send({ embeds: [embed().setTitle(guild.name).setDescription(fillWelcome(s.dmMessage, vars))] }).catch(() => {});
  }
}

async function onLeave(member: GuildMember | PartialGuildMember) {
  await recordInviteLeave(member.guild.id, member.id).catch(() => {});
  await prisma.verifyChallenge.deleteMany({ where: { guildId: member.guild.id, memberId: member.id } }).catch(() => {});
  const s = await prisma.onboardingSettings.findUnique({ where: { guildId: member.guild.id } });
  if (!s?.leaveOn || !s.leaveChannelId || member.user?.bot) return;
  const text = fillWelcome(s.leaveMessage, { userId: member.id, username: member.displayName ?? member.user?.username ?? "Someone", server: member.guild.name, memberCount: member.guild.memberCount });
  await sendTo(member.guild, s.leaveChannelId, { content: text, allowedMentions: { parse: [] } });
}

// ───────────── Temp voice ─────────────

async function onVoice(before: VoiceState, after: VoiceState) {
  if (before.channelId === after.channelId) return;
  const guild = after.guild;
  // Left a temp channel: delete it once it's empty.
  if (before.channelId) {
    const temp = await prisma.tempVoice.findUnique({ where: { channelId: before.channelId } });
    if (temp && before.channel && before.channel.members.size === 0) {
      await before.channel.delete("KOBAbot temp voice: empty").catch(() => {});
      await prisma.tempVoice.delete({ where: { channelId: temp.channelId } }).catch(() => {});
    }
  }
  if (!after.channelId || !after.member) return;
  const s = await prisma.onboardingSettings.findUnique({ where: { guildId: guild.id } });
  if (!s?.tempHubId || after.channelId !== s.tempHubId) return;
  const hub = after.channel;
  const name = s.tempName.replace(/\{username\}/g, after.member.displayName).replace(/\{user\}/g, after.member.displayName).slice(0, 100) || "Voice";
  try {
    const ch = await guild.channels.create({
      name,
      type: ChannelType.GuildVoice,
      parent: s.tempCategoryId ?? hub?.parentId ?? undefined,
      userLimit: s.tempLimit || undefined,
      permissionOverwrites: [{ id: after.member.id, allow: ["ManageChannels", "MoveMembers", "MuteMembers"] }],
      reason: "KOBAbot temp voice",
    });
    await prisma.tempVoice.create({ data: { channelId: ch.id, guildId: guild.id, ownerId: after.member.id } });
    await after.setChannel(ch).catch(() => {});
  } catch (err) {
    console.warn("[onboarding] temp voice:", (err as Error).message);
  }
}

/** Removes temp channels left empty while the bot was offline. */
async function sweepTempVoice(client: Client<true>) {
  const rows = await prisma.tempVoice.findMany({ where: { guildId: { in: [...client.guilds.cache.keys()] } } });
  for (const r of rows) {
    const ch = await client.channels.fetch(r.channelId).catch(() => null);
    if (!ch || (ch.isVoiceBased() && ch.members.size === 0)) {
      if (ch) await ch.delete("KOBAbot temp voice: empty").catch(() => {});
      await prisma.tempVoice.delete({ where: { channelId: r.channelId } }).catch(() => {});
    }
  }
}

// ───────────── Time roles and captcha timeouts ─────────────

async function tick(client: Client<true>) {
  const rows = await prisma.onboardingSettings.findMany({ where: { guildId: { in: [...client.guilds.cache.keys()] } } });
  for (const s of rows) {
    const timeRoles = parseTimeRoles(s.timeRoles);
    const kickAfter = s.verifyOn && s.verifyKick && s.verifiedRoleId && s.verifyTimeoutMin > 0 ? s.verifyTimeoutMin : 0;
    if (!timeRoles.length && !kickAfter) continue;
    const guild = client.guilds.cache.get(s.guildId);
    if (!guild) continue;
    const members = await guild.members.fetch().catch(() => null);
    if (!members) continue;
    const now = Date.now();
    for (const m of members.values()) {
      if (m.user.bot || !m.joinedTimestamp) continue;
      const mins = (now - m.joinedTimestamp) / 60_000;
      for (const tr of timeRoles) {
        if (mins >= tr.minutes && !m.roles.cache.has(tr.roleId)) await m.roles.add(tr.roleId, "KOBAbot time role").catch(() => {});
      }
      if (kickAfter && mins >= kickAfter && !m.roles.cache.has(s.verifiedRoleId!) && m.kickable) {
        await m.send({ embeds: [embed().setDescription(`You were removed from **${guild.name}** because you didn't verify in time. You can join again and verify.`)] }).catch(() => {});
        await m.kick("KOBAbot: not verified in time").catch(() => {});
      }
    }
  }
}

export function startOnboarding(client: Client<true>, membersIntent: boolean) {
  void (async () => {
    for (const g of client.guilds.cache.values()) {
      const snap = await snapInvites(g);
      if (snap) invites.set(g.id, snap);
    }
  })();
  client.on(Events.GuildCreate, async (g) => {
    const snap = await snapInvites(g);
    if (snap) invites.set(g.id, snap);
  });
  client.on(Events.InviteCreate, (inv) => {
    if (!inv.guild) return;
    const snap = invites.get(inv.guild.id) ?? new Map();
    snap.set(inv.code, { uses: inv.uses ?? 0, inviterId: inv.inviterId ?? null });
    invites.set(inv.guild.id, snap);
  });
  client.on(Events.InviteDelete, (inv) => {
    if (inv.guild) invites.get(inv.guild.id)?.delete(inv.code);
  });
  client.on(Events.VoiceStateUpdate, (b, a) => void onVoice(b, a).catch((err) => console.error("temp voice:", err)));
  void sweepTempVoice(client).catch(() => {});
  if (!membersIntent) return;
  client.on(Events.GuildMemberAdd, (m) => void onJoin(m).catch((err) => console.error("onboarding join:", err)));
  client.on(Events.GuildMemberRemove, (m) => void onLeave(m).catch((err) => console.error("onboarding leave:", err)));
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await tick(client);
    } catch (err) {
      console.error("onboarding tick:", err);
    } finally {
      running = false;
    }
  }, 5 * 60_000);
}

// ───────────── Verify panel ─────────────

export function buildVerifyPanel(guildName: string) {
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("check")}Verify to join ${guildName}`)
        .setDescription("Press **Verify**, read the code in the picture, then press **Enter code** and type it. You have three tries."),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("vf", "start"), "Verify", "check", ButtonStyle.Danger))],
  };
}

// ───────────── Where do you play? ─────────────

function platformRow(picked: string[] = []) {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(cid("vf", "plat"))
      .setPlaceholder("Where do you play? Pick all that apply")
      .setMinValues(0)
      .setMaxValues(PLATFORMS.length)
      .addOptions(PLATFORMS.map((p) => ({ label: p.label, value: p.id, default: picked.includes(p.id) }))),
  );
}

/** The "Where do you play?" question. Members pick one or more and get each answer's role. */
export function buildPlatformPanel() {
  return {
    embeds: [embed().setTitle(`${iconText("games")}Where do you play?`).setDescription("Pick every platform you play on to get its role. Pick again any time to change it.")],
    components: [platformRow()],
  };
}

export async function handlePlatformSelect(i: StringSelectMenuInteraction) {
  try {
    const s = await getOnboarding(i.guildId!);
    const roles = platformRoles(s);
    if (!s.platformOn || !roles.length) return void (await i.reply({ embeds: [embed().setDescription("Platform roles aren't set up on this server.")], ...PRIVATE }));
    const member = await i.guild!.members.fetch(i.user.id);
    const add = roles.filter((r) => i.values.includes(r.id) && !member.roles.cache.has(r.roleId)).map((r) => r.roleId);
    const remove = roles.filter((r) => !i.values.includes(r.id) && member.roles.cache.has(r.roleId)).map((r) => r.roleId);
    if (add.length) await member.roles.add(add, "KOBAbot: where do you play");
    if (remove.length) await member.roles.remove(remove, "KOBAbot: where do you play");
    const now = roles.filter((r) => i.values.includes(r.id)).map((r) => r.label);
    const text = now.length ? `${iconText("check")}You play on **${now.join(", ")}**.` : "No platform roles now.";
    const fromPanel = !i.message.flags.has("Ephemeral");
    if (fromPanel) await i.reply({ embeds: [embed().setDescription(text)], ...PRIVATE });
    else await i.update({ embeds: [embed().setDescription(text)], components: [platformRow(i.values)] });
  } catch (err) {
    await replyError(i, err);
  }
}

async function challengeReply(guildId: string, memberId: string, note = "") {
  const code = await startChallenge(guildId, memberId);
  const png = await renderCaptcha(code);
  return {
    embeds: [embed().setTitle("Type this code").setDescription(`${note}Read the code in the picture, then press **Enter code**. Letters only, no spaces.`).setImage("attachment://code.png")],
    files: [new AttachmentBuilder(png, { name: "code.png" })],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("vf", "enter"), "Enter code", "check", ButtonStyle.Danger), button(cid("vf", "start"), "New code", "refund"))],
  };
}

export async function handleVerifyButton(i: ButtonInteraction, parts: string[]) {
  try {
    const s = await getOnboarding(i.guildId!);
    if (!s.verifyOn || !s.verifiedRoleId) return void (await i.reply({ embeds: [embed().setDescription("Verification isn't set up on this server.")], ...PRIVATE }));
    const member = await i.guild!.members.fetch(i.user.id);
    if (member.roles.cache.has(s.verifiedRoleId)) return void (await i.reply({ embeds: [embed().setDescription(`${iconText("check")}You're already verified.`)], ...PRIVATE }));
    if (parts[1] === "start") {
      const fresh = !i.message.flags.has("Ephemeral");
      const payload = await challengeReply(i.guildId!, i.user.id);
      return void (await (fresh ? i.reply({ ...payload, ...PRIVATE }) : i.update({ ...payload, attachments: [] })));
    }
    if (parts[1] === "enter") {
      return void (await i.showModal(
        new ModalBuilder()
          .setCustomId(cid("vf", "m"))
          .setTitle("Enter the code")
          .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("code").setLabel("Code from the picture").setStyle(TextInputStyle.Short).setMinLength(3).setMaxLength(10))),
      ));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleVerifyModal(i: ModalSubmitInteraction) {
  try {
    const s = await getOnboarding(i.guildId!);
    if (!s.verifyOn || !s.verifiedRoleId) return;
    const r = await answerChallenge(i.guildId!, i.user.id, i.fields.getTextInputValue("code"));
    if (r.ok) {
      const member = await i.guild!.members.fetch(i.user.id);
      await member.roles.add(s.verifiedRoleId, "KOBAbot captcha passed");
      const ask = s.platformOn && platformRoles(s).length > 0;
      return void (await i.reply({
        embeds: [embed().setDescription(`${iconText("check")}Verified. Welcome to **${i.guild!.name}**!${ask ? "\n\nOne more thing: **where do you play?**" : ""}`)],
        components: ask ? [platformRow()] : [],
        ...PRIVATE,
      }));
    }
    if (r.triesLeft > 0) {
      return void (await i.reply({ ...(await challengeReply(i.guildId!, i.user.id, `${iconText("cross")}Wrong code. ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left.\n\n`)), ...PRIVATE }));
    }
    if (r.reason === "none") return void (await i.reply({ embeds: [embed().setDescription("That code ran out. Press **Verify** again.")], ...PRIVATE }));
    if (s.verifyKick) {
      const member = await i.guild!.members.fetch(i.user.id).catch(() => null);
      await i.reply({ embeds: [embed().setDescription(`${iconText("cross")}Three wrong codes. You'll be removed from the server; you can join again and retry.`)], ...PRIVATE });
      if (member?.kickable) await member.kick("KOBAbot: three wrong captcha codes").catch(() => {});
      return;
    }
    await i.reply({ embeds: [embed().setDescription(`${iconText("cross")}Three wrong codes. Press **Verify** to get a new one.`)], ...PRIVATE });
  } catch (err) {
    await replyError(i, err);
  }
}

// ───────────── /me invites ─────────────

export async function invitesView(guildId: string, userId: string) {
  const st = await inviteStats(guildId, userId);
  const top = st.top.length ? st.top.map((t, n) => `**${n + 1}.** <@${t.inviterId}> · ${t.count}`).join("\n") : "Nobody yet.";
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("link")}Invites`)
        .setDescription(`You brought in **${st.active}** member${st.active === 1 ? "" : "s"} who are still here${st.left ? ` (${st.left} left)` : ""}.\n${st.invitedBy ? `You were invited by <@${st.invitedBy}>.` : "We don't know who invited you."}`)
        .addFields({ name: "Top inviters", value: top }),
    ],
    allowedMentions: { parse: [] as [] },
  };
}
