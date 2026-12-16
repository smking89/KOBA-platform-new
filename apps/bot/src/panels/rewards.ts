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
  answerRival,
  challengeRival,
  claimBounties,
  createVoucher,
  expireRivals,
  getBountySettings,
  getReferralSettings,
  myReferralCode,
  myRivals,
  openBounties,
  placeBounty,
  prisma,
  recordRivalKill,
  redeemReferral,
  redeemVoucher,
  referralLeaderboard,
  refundExpiredBounties,
} from "@kobabot/core";
import { iconText } from "../icons";
import { PRIVATE, audit, button, cid, embed, formatAmount, replyError } from "../ui";

/** Referrals, redeem codes, bounties and rivals. */

const money = async (currencyId: string, amount: number) => {
  const c = await prisma.currency.findUnique({ where: { id: currencyId } });
  return c ? `${c.emoji} **${formatAmount(amount)} ${c.name}**` : `**${formatAmount(amount)}**`;
};

async function findCurrency(guildId: string, value: string) {
  const c =
    (await prisma.currency.findFirst({ where: { guildId, id: value } })) ??
    (await prisma.currency.findFirst({ where: { guildId, name: { equals: value.trim(), mode: "insensitive" } } }));
  if (!c) throw new UserError("no_currency", `There's no currency called "${value}".`);
  return c;
}

// ── Referrals ──

export async function referCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  const sub = i.options.getSubcommand();
  const s = await getReferralSettings(guildId);
  if (!s.enabled) throw new UserError("off", "Referrals are off on this server.");
  if (sub === "code") {
    const code = await myReferralCode(guildId, i.user.id);
    const reward = s.currencyId && s.ownerReward ? ` You get ${await money(s.currencyId, s.ownerReward)} each time a new member uses it.` : "";
    return void (await i.reply({ embeds: [embed().setTitle("Your referral code").setDescription(`**${code.code}**\nNew members open /menu → Referrals → Use a friend's code.${reward}\nUsed ${code.uses} time${code.uses === 1 ? "" : "s"}.`)], ...PRIVATE }));
  }
  if (sub === "redeem") {
    const member = await i.guild!.members.fetch(i.user.id);
    const r = await redeemReferral(guildId, i.user.id, i.options.getString("code", true), member.joinedAt);
    await audit(guildId, i.user.id, "referral.redeem", r.ownerId);
    const got = r.currency && r.newReward ? ` You got ${await money(r.currency.id, r.newReward)}.` : "";
    return void (await i.reply({ embeds: [embed().setDescription(`Code used. Thanks for joining through <@${r.ownerId}>!${got}`)], ...PRIVATE }));
  }
  const top = await referralLeaderboard(guildId);
  return void (await i.reply({ embeds: [embed().setTitle("Top referrers").setDescription(top.length ? top.map((c, n) => `**${n + 1}.** <@${c.ownerId}> · ${c.uses}`).join("\n") : "Nobody has referred anyone yet.")], ...PRIVATE, allowedMentions: { parse: [] } }));
}

// ── Redeem codes ──

export async function redeemCommand(i: ChatInputCommandInteraction) {
  const r = await redeemVoucher(i.guildId!, i.user.id, i.options.getString("code", true));
  const got: string[] = [];
  if (r.currency && r.amount) got.push(await money(r.currency.id, r.amount));
  if (r.roleId) {
    const ok = await i.guild!.members.addRole({ user: i.user.id, role: r.roleId, reason: "Redeem code" }).then(() => true).catch(() => false);
    got.push(ok ? `the <@&${r.roleId}> role` : "a role I couldn't give you (ask staff)");
  }
  await audit(i.guildId!, i.user.id, "voucher.redeem", i.options.getString("code", true).toUpperCase());
  await i.reply({ embeds: [embed().setTitle("Code redeemed").setDescription(`You got ${got.join(" and ")}.`)], ...PRIVATE, allowedMentions: { parse: [] } });
}

export async function voucherCommand(i: ChatInputCommandInteraction) {
  const currencyName = i.options.getString("currency");
  const currency = currencyName ? await findCurrency(i.guildId!, currencyName) : null;
  const v = await createVoucher(i.guildId!, i.user.id, {
    code: i.options.getString("code") ?? undefined,
    currencyId: currency?.id ?? null,
    amount: i.options.getInteger("amount") ?? 0,
    roleId: i.options.getRole("role")?.id ?? null,
    maxUses: i.options.getInteger("uses") ?? 1,
    days: i.options.getInteger("days"),
  });
  await audit(i.guildId!, i.user.id, "voucher.create", v.code);
  await i.reply({ embeds: [embed().setTitle("Redeem code made").setDescription(`**${v.code}** · ${v.maxUses} use${v.maxUses === 1 ? "" : "s"}${v.expiresAt ? ` · ends <t:${Math.floor(v.expiresAt.getTime() / 1000)}:R>` : ""}\nPlayers open /menu → Redeem a code.`)], ...PRIVATE });
}

// ── Bounties ──

export async function buildBountyBoard(guildId: string) {
  const list = await openBounties(guildId, 15);
  const lines = await Promise.all(list.map(async (b) => `**${b.target}** · ${await money(b.currencyId, b.amount)} · by <@${b.placerId}> · ends <t:${Math.floor(b.expiresAt.getTime() / 1000)}:R>`));
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("raffle")}Bounty board`)
        .setDescription([lines.length ? lines.join("\n") : "No bounties right now.", "", "Kill the target on the server with a linked gamertag to collect. Unclaimed bounties go back to whoever placed them."].join("\n")),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("bt", "new"), "Place a bounty", "raffle", ButtonStyle.Danger), button(cid("bt", "list"), "Refresh", "top"))],
    allowedMentions: { parse: [] as never[] },
  };
}

async function place(i: ChatInputCommandInteraction | ModalSubmitInteraction, gamertag: string, currencyName: string, amount: number) {
  const guildId = i.guildId!;
  const currency = await findCurrency(guildId, currencyName);
  const { bounty } = await placeBounty(guildId, i.user.id, { gamertag, currencyId: currency.id, amount });
  await audit(guildId, i.user.id, "bounty.place", bounty.target, { amount, currencyId: currency.id });
  const s = await getBountySettings(guildId);
  const ch = s.channelId ? await i.guild!.channels.fetch(s.channelId).catch(() => null) : null;
  const text = `${iconText("raffle")}<@${i.user.id}> put ${await money(currency.id, amount)} on **${bounty.target}**. Kill them on the server to collect.`;
  if (ch?.isSendable()) await ch.send({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
  await i.reply({ embeds: [embed().setDescription(`Bounty placed. ${await money(currency.id, amount)} was taken from your wallet and goes to whoever kills **${bounty.target}**, or comes back to you if nobody does in time.`)], ...PRIVATE });
}

export async function bountyCommand(i: ChatInputCommandInteraction) {
  if (i.options.getSubcommand() === "list") return void (await i.reply({ ...(await buildBountyBoard(i.guildId!)), ...PRIVATE }));
  await place(i, i.options.getString("gamertag", true), i.options.getString("currency", true), i.options.getInteger("amount", true));
}

export async function handleBountyButton(i: ButtonInteraction, parts: string[]) {
  try {
    if (parts[1] === "list") return void (await i.reply({ ...(await buildBountyBoard(i.guildId!)), ...PRIVATE }));
    if (parts[1] === "new") {
      const row = (t: TextInputBuilder) => new ActionRowBuilder<TextInputBuilder>().addComponents(t);
      return void (await i.showModal(
        new ModalBuilder()
          .setCustomId(cid("bt", "newm"))
          .setTitle("Place a bounty")
          .addComponents(
            row(new TextInputBuilder().setCustomId("gamertag").setLabel("Target's gamertag").setStyle(TextInputStyle.Short).setMaxLength(32)),
            row(new TextInputBuilder().setCustomId("amount").setLabel("Amount").setStyle(TextInputStyle.Short).setMaxLength(12)),
            row(new TextInputBuilder().setCustomId("currency").setLabel("Currency name").setStyle(TextInputStyle.Short).setMaxLength(40)),
          ),
      ));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleBountyModal(i: ModalSubmitInteraction) {
  try {
    const amount = Number(i.fields.getTextInputValue("amount").replace(/[,\s]/g, ""));
    await place(i, i.fields.getTextInputValue("gamertag"), i.fields.getTextInputValue("currency"), Number.isFinite(amount) ? amount : 0);
  } catch (err) {
    await replyError(i, err);
  }
}

// ── Rivals ──

const rivalLine = (r: Awaited<ReturnType<typeof myRivals>>[number]) =>
  `**${r.challengerTag}** ${r.challengerKills} : ${r.opponentKills} **${r.opponentTag}** · first to ${r.target}${r.status === "pending" ? " · waiting for an answer" : ""}`;

export async function rivalCommand(i: ChatInputCommandInteraction) {
  const guildId = i.guildId!;
  if (i.options.getSubcommand() === "status") {
    const list = await myRivals(guildId, i.user.id);
    return void (await i.reply({ embeds: [embed().setTitle("Your rivalries").setDescription(list.length ? list.map(rivalLine).join("\n") : "No rivalry right now. Challenge someone from /menu → Rivals.")], ...PRIVATE }));
  }
  const opponent = i.options.getUser("player", true);
  if (opponent.bot) throw new UserError("bot", "Pick a player.");
  const r = await challengeRival(guildId, i.user.id, opponent.id, i.options.getInteger("kills", true));
  await i.reply({
    content: `<@${opponent.id}>`,
    allowedMentions: { users: [opponent.id] },
    embeds: [embed().setTitle(`${iconText("duel")}Rival challenge`).setDescription(`<@${i.user.id}> (**${r.challengerTag}**) challenges you (**${r.opponentTag}**): first to **${r.target}** kills on each other wins. Answer within 15 minutes.`)],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("rv", "yes", r.id), "Accept", "check", ButtonStyle.Success), button(cid("rv", "no", r.id), "Decline", "cross"))],
  });
  const msg = await i.fetchReply();
  await prisma.rival.update({ where: { id: r.id }, data: { channelId: msg.channelId, messageId: msg.id } });
}

export async function handleRivalButton(i: ButtonInteraction, parts: string[]) {
  try {
    const r = await answerRival(i.guildId!, parts[2]!, i.user.id, parts[1] === "yes");
    await i.update({
      embeds: [embed().setTitle(`${iconText("duel")}Rivals`).setDescription(r.status === "active" ? `It's on: **${r.challengerTag}** vs **${r.opponentTag}**, first to **${r.target}** kills on each other. Kills on the server count by themselves.` : `<@${r.opponentId}> declined.`)],
      components: [],
      allowedMentions: { parse: [] },
    });
  } catch (err) {
    await replyError(i, err);
  }
}

/** Called for every player kill: pays bounties and moves rivalries. Returns lines to announce. */
export async function onPlayerKill(guildId: string, killer: string, victim: string) {
  const lines: string[] = [];
  for (const c of await claimBounties(guildId, killer, victim)) {
    for (const p of c.paid) lines.push(`${iconText("raffle")}**${c.killer}** (<@${c.killerId}>) killed **${c.victim}** and collected the bounty of ${await money(p.currencyId, p.amount)}.`);
  }
  for (const r of await recordRivalKill(guildId, killer, victim)) {
    lines.push(
      r.status === "done"
        ? `${iconText("duel")}**${r.winnerId === r.challengerId ? r.challengerTag : r.opponentTag}** wins the rivalry ${r.challengerKills} : ${r.opponentKills}!`
        : `${iconText("duel")}Rivals: **${r.challengerTag}** ${r.challengerKills} : ${r.opponentKills} **${r.opponentTag}** (first to ${r.target})`,
    );
  }
  return lines;
}

export async function bountyChannel(guildId: string) {
  return (await getBountySettings(guildId)).channelId;
}

/** Refunds expired bounties and closes old rivalries every 5 minutes. */
export function startRewardsLoop(_client: Client<true>) {
  setInterval(() => {
    void refundExpiredBounties().catch((err) => console.error("bounty refunds:", err));
    void expireRivals().catch((err) => console.error("rival expiry:", err));
  }, 300_000).unref();
}
