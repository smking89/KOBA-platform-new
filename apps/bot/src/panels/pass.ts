import { ActionRowBuilder, AttachmentBuilder, ButtonStyle, type ButtonBuilder, type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { UserError, claimPass, earnedBadges, getPassSettings, levelProgress, passBadgeArt, passLeaderboard, passStatus, prisma, rankKey } from "@kobabot/core";
import { renderBadge } from "../render";
import { PRIVATE, audit, button, cid, embed, formatAmount, linkButton } from "../ui";

/** Battle pass panel (/me pass) and badges (/me badges). */

type Repliable = ChatInputCommandInteraction | ButtonInteraction;

async function isVip(i: Repliable, vipRoleId: string | null) {
  if (!vipRoleId) return false;
  const m = (i.member as GuildMember | null) ?? (await i.guild!.members.fetch(i.user.id).catch(() => null));
  return !!m && "cache" in m.roles && m.roles.cache.has(vipRoleId);
}

const bar = (into: number, need: number, width = 14) => {
  const n = Math.round((Math.min(into, need) / Math.max(1, need)) * width);
  return "▰".repeat(n) + "▱".repeat(width - n);
};

export async function passView(i: Repliable, notice?: string) {
  const guildId = i.guildId!;
  const s = await getPassSettings(guildId);
  if (!s.enabled) throw new UserError("off", "The battle pass is off on this server. Staff can turn it on in the dashboard.");
  const vip = await isVip(i, s.vipRoleId);
  const st = await passStatus(guildId, i.user.id, vip);
  const cur = st.currency;
  const reward = (r: { amount: number; roleId: string | null; track: string }) =>
    [r.amount && cur ? `${cur.emoji} ${formatAmount(r.amount)}` : null, r.roleId ? `<@&${r.roleId}>` : null].filter(Boolean).join(" + ") + (r.track === "vip" ? " (VIP)" : "");
  const earn = [s.xpKill && `${s.xpKill} per kill`, s.xpPveKill && `${s.xpPveKill} per PvE kill`, s.xpDaily && `${s.xpDaily} per /me daily`, s.xpGame && `${s.xpGame} per game`].filter(Boolean).join(" · ");
  const lines = [
    notice ? `**${notice}**\n` : "",
    `**Tier ${st.tier} / ${s.tiers}**${vip ? " · VIP" : ""}`,
    st.tier >= s.tiers ? "Pass complete!" : `${bar(st.into, s.xpPerTier)} ${formatAmount(st.into)} / ${formatAmount(s.xpPerTier)} XP`,
    "",
    st.waiting.length ? `**Ready to claim:** ${st.waiting.map((r) => `T${r.tier} ${reward(r)}`).join(", ")}` : "Nothing waiting to claim.",
    st.next.length ? `**Coming up:** ${st.next.map((r) => `T${r.tier} ${reward(r)}`).join(", ")}` : "",
    "",
    earn ? `Earn XP: ${earn}.` : "",
    !vip && s.vipRoleId ? `VIP members also get the VIP track${s.vipPrice ? ` (${s.vipPrice})` : ""}.` : "",
  ].filter((l, n, a) => l !== "" || (n > 0 && a[n - 1] !== ""));
  const art = passBadgeArt(st.tier, s.tiers);
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    button(cid("bp", "claim"), "Claim", "check", ButtonStyle.Success).setDisabled(!st.waiting.length),
    button(cid("bp", "top"), "Top", "top"),
    button(cid("bp", "badges"), "Badges", "player"),
  );
  if (!vip && s.vipUrl) row.addComponents(linkButton(s.vipUrl, s.vipPrice ? `Get VIP · ${s.vipPrice}` : "Get VIP", "shop"));
  return {
    embeds: [embed().setTitle(`Battle pass · ${s.seasonName}`).setDescription(lines.join("\n")).setThumbnail("attachment://pass.png")],
    files: [new AttachmentBuilder(await renderBadge(art, 160, vip ? "vip" : "free"), { name: "pass.png" })],
    components: [row],
    allowedMentions: { parse: [] as never[] },
  };
}

export async function badgesView(i: Repliable) {
  const guildId = i.guildId!;
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: i.user.id } } });
  const out: string[] = [];
  const s = await getPassSettings(guildId);
  if (s.enabled) {
    const st = await passStatus(guildId, i.user.id, false);
    if (st.tier > 0) out.push(`Battle pass tier ${st.tier} (${s.seasonName})`);
  }
  let top = "unranked";
  if (link) {
    const ranked = await prisma.rankedPlayer.findUnique({ where: { key: rankKey(link.gamertag) } });
    const stat = await prisma.playerStat.aggregate({ where: { gamertag: { equals: link.gamertag, mode: "insensitive" } }, _sum: { kills: true }, _max: { bestStreak: true } }).catch(() => null);
    const lv = levelProgress(ranked?.xp ?? 0);
    const badges = earnedBadges({ peakScore: ranked?.peakScore ?? 0, fights: ranked?.fights ?? 0, xp: lv.xp, kills: stat?._sum.kills ?? 0, bestStreak: stat?._max.bestStreak ?? 0 });
    out.push(...badges.map((b) => b.label));
    if (badges.length) top = badges[badges.length - 1]!.art;
    out.unshift(`Level ${lv.level} · ${link.gamertag}`);
  }
  const desc = out.length ? out.map((l) => `• ${l}`).join("\n") : "No badges yet. Link your gamertag with `/me link`, then earn them from kills, streaks, levels and the battle pass.";
  return {
    embeds: [embed().setTitle(`${i.user.username}'s badges`).setDescription(desc).setThumbnail("attachment://badge.png")],
    files: [new AttachmentBuilder(await renderBadge(top), { name: "badge.png" })],
    components: s.enabled ? [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("bp", "open"), "Battle pass", "top"))] : [],
  };
}

export async function passCommand(i: ChatInputCommandInteraction, which: "pass" | "badges") {
  await i.reply({ ...(which === "pass" ? await passView(i) : await badgesView(i)), ...PRIVATE });
}

export async function handlePassButton(i: ButtonInteraction, parts: string[]) {
  const action = parts[1];
  const fresh = !i.message.flags.has("Ephemeral");
  const send = async (payload: Awaited<ReturnType<typeof passView>> | Awaited<ReturnType<typeof badgesView>>) => (fresh ? i.reply({ ...payload, ...PRIVATE }) : i.update(payload));
  if (action === "open") return void (await send(await passView(i)));
  if (action === "badges") return void (await send(await badgesView(i)));
  if (action === "top") {
    const s = await getPassSettings(i.guildId!);
    const top = await passLeaderboard(i.guildId!);
    return void (await i.reply({ embeds: [embed().setTitle(`Battle pass top · ${s.seasonName}`).setDescription(top.length ? top.map((r, n) => `**${n + 1}.** <@${r.discordId}> · tier ${r.tier} · ${formatAmount(r.xp)} XP`).join("\n") : "Nobody has XP yet.")], ...PRIVATE, allowedMentions: { parse: [] } }));
  }
  if (action === "claim") {
    const s = await getPassSettings(i.guildId!);
    const vip = await isVip(i, s.vipRoleId);
    const r = await claimPass(i.guildId!, i.user.id, vip);
    const given: string[] = [];
    for (const role of r.roles) {
      const ok = await i.guild!.members.addRole({ user: i.user.id, role, reason: "Battle pass reward" }).then(() => true).catch(() => false);
      given.push(ok ? `<@&${role}>` : "a role I couldn't give (ask staff)");
    }
    await audit(i.guildId!, i.user.id, "pass.claim", null, { tier: r.tier, paid: r.paid });
    const got = [r.paid && r.currency ? `${r.currency.emoji} ${formatAmount(r.paid)} ${r.currency.name}` : null, ...given].filter(Boolean).join(", ");
    return void (await send(await passView(i, got ? `Claimed: ${got}` : `Claimed up to tier ${r.tier}.`)));
  }
}
