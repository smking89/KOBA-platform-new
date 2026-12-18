import {
  ActionRowBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  type ButtonBuilder,
  type ButtonInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type UserSelectMenuInteraction,
} from "discord.js";
import {
  UserError,
  addRaidAlert,
  myRaidAlerts,
  removeRaidAlerts,
  bankView,
  challengeRival,
  moveBank,
  myPlaytime,
  parseMilestones,
  getReferralSettings,
  myReferralCode,
  myRivals,
  prisma,
  rankCard,
  rankKey,
  redeemReferral,
  redeemVoucher,
  referralLeaderboard,
  transfer,
} from "@kobabot/core";
import { iconText } from "../icons";
import { invitesView } from "../onboarding";
import { PRIVATE, audit, button, cid, embed, formatAmount, replyError } from "../ui";

/**
 * Player actions that used to be their own slash commands (/pay, /refer, /me redeem, /rival,
 * /me rank, /me unlink, /me invites). They now open from /menu, with forms instead of options.
 * customIds: kb:mn:<action>:<args>
 */

export async function linkedGamertag(guildId: string, discordId: string) {
  return (await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } }))?.gamertag ?? null;
}

export async function rankEmbed(gamertag: string) {
  const c = rankCard(await prisma.rankedPlayer.findUnique({ where: { key: rankKey(gamertag) } }));
  return embed()
    .setTitle(`${gamertag} · ${c.tier.label}`)
    .addFields(
      { name: "Rank score", value: String(c.score), inline: true },
      { name: "Level", value: String(c.level), inline: true },
      { name: "XP", value: String(c.xp), inline: true },
      { name: "Prestige", value: String(c.prestige), inline: true },
    );
}

const money = async (currencyId: string, amount: number) => {
  const c = await prisma.currency.findUnique({ where: { id: currencyId } });
  return c ? `${c.emoji} **${formatAmount(amount)} ${c.name}**` : `**${formatAmount(amount)}**`;
};

const row = (t: TextInputBuilder) => new ActionRowBuilder<TextInputBuilder>().addComponents(t);

async function bankPanel(guildId: string, userId: string) {
  const { rules, rows } = await bankView(guildId, userId);
  const lines = rows.map((r) => `${r.currency.emoji} **${r.currency.name}** · wallet ${formatAmount(r.wallet)} · bank ${formatAmount(r.bank)}`);
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("balance")}Bank`)
        .setDescription(
          [
            "Banked coins are safe: you don't lose them when you die or get killed. Spend from your wallet.",
            rules.bankMax != null ? `You can bank up to ${formatAmount(rules.bankMax)} of each currency.` : "",
            "",
            ...(lines.length ? lines : ["No currencies yet."]),
          ]
            .filter((l, n) => l || n > 0)
            .join("\n"),
        ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("mn", "bkin"), "Deposit", "give", ButtonStyle.Success), button(cid("mn", "bkout"), "Withdraw", "take")),
    ],
  };
}

function bankModal(id: "bkdep" | "bkwd", title: string) {
  return new ModalBuilder()
    .setCustomId(cid("mn", id))
    .setTitle(title)
    .addComponents(
      row(new TextInputBuilder().setCustomId("currency").setLabel("Currency").setStyle(TextInputStyle.Short).setMaxLength(40)),
      row(new TextInputBuilder().setCustomId("amount").setLabel("Amount").setStyle(TextInputStyle.Short).setMaxLength(12)),
    );
}

async function playtimeView(guildId: string, userId: string) {
  const p = await myPlaytime(guildId, userId);
  const r = p.rules;
  if (!r || (!r.playtimeOn && !r.streakOn)) throw new UserError("off", "Playtime rewards are off on this server.");
  const hours = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
  const lines = [`Played today: **${hours(p.todayMin)}** · all time: **${hours(p.totalMin)}**`];
  if (r.playtimeOn) {
    const c = r.playtimeCurrencyId ? await prisma.currency.findUnique({ where: { id: r.playtimeCurrencyId } }) : null;
    lines.push(`Playtime pay: ${c ? `${c.emoji} ${formatAmount(r.playtimeAmount)} ${c.name}` : formatAmount(r.playtimeAmount)} every ${r.playtimeMinutes} minutes online.`);
  }
  if (r.streakOn) {
    const next = parseMilestones(r.streakMilestones, "days").find((m) => m.at > p.streak);
    lines.push(
      "",
      `Login streak: **${p.streak} day${p.streak === 1 ? "" : "s"}** (best ${p.bestStreak}). ${p.countedToday ? "Today counts." : `Play ${r.streakMinutes} minutes today to keep it.`}`,
      next ? `Next reward at day ${next.at}: ${formatAmount(next.amount)}.` : "",
    );
  }
  return { embeds: [embed().setTitle(`${iconText("clock")}Playtime`).setDescription(lines.filter((l, n) => l || n > 0).join("\n"))] };
}

function codeModal(id: string, title: string, label: string) {
  return new ModalBuilder()
    .setCustomId(cid("mn", id))
    .setTitle(title)
    .addComponents(row(new TextInputBuilder().setCustomId("code").setLabel(label).setStyle(TextInputStyle.Short).setMinLength(2).setMaxLength(24)));
}

/** Opens a /menu destination. Called with the menu pick. */
export async function menuAction(i: StringSelectMenuInteraction, dest: string) {
  try {
    const guildId = i.guildId!;
    switch (dest) {
      case "pay":
        return void (await i.reply({
          embeds: [embed().setTitle(`${iconText("give")}Pay a player`).setDescription("Pick who to pay. Then type the currency and amount.")],
          components: [new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder().setCustomId(cid("mn", "payto")).setPlaceholder("Who to pay"))],
          ...PRIVATE,
        }));
      case "redeem":
        return void (await i.showModal(codeModal("redm", "Redeem a code", "The code")));
      case "rank": {
        const tag = await linkedGamertag(guildId, i.user.id);
        if (!tag) throw new UserError("link", "Link your gamertag first: /link or Link gamertag in /menu.");
        return void (await i.reply({ embeds: [await rankEmbed(tag)], ...PRIVATE }));
      }
      case "unlink": {
        const tag = await linkedGamertag(guildId, i.user.id);
        if (!tag) return void (await i.reply({ embeds: [embed().setDescription("You don't have a gamertag linked here.")], ...PRIVATE }));
        return void (await i.reply({
          embeds: [embed().setTitle("Unlink gamertag").setDescription(`Unlink **${tag}** from this server? You can link again any time with /link.`)],
          components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("mn", "unlink"), "Unlink", "cross", ButtonStyle.Danger))],
          ...PRIVATE,
        }));
      }
      case "invites":
        return void (await i.reply({ ...(await invitesView(guildId, i.user.id)), ...PRIVATE }));
      case "refer":
        return void (await i.reply({ ...(await referView(guildId, i.user.id)), ...PRIVATE }));
      case "rivals":
        return void (await i.reply({ ...(await rivalsView(guildId, i.user.id)), ...PRIVATE }));
      case "bank":
        return void (await i.reply({ ...(await bankPanel(guildId, i.user.id)), ...PRIVATE }));
      case "playtime":
        return void (await i.reply({ ...(await playtimeView(guildId, i.user.id)), ...PRIVATE }));
      case "raid":
        return void (await i.reply({ ...(await raidView(guildId, i.user.id)), ...PRIVATE }));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

async function raidView(guildId: string, userId: string) {
  const [mine, on] = await Promise.all([myRaidAlerts(guildId, userId), prisma.moderationSettings.count({ where: { raidAlerts: true, server: { guildId } } })]);
  const lines = [
    on ? "" : "**Raid alerts are off on this server.** Staff turn them on in the dashboard under Moderation.\n",
    "1. At your base, wire a sensor (like an HBHF sensor or a tripwire) to an **RF broadcaster**.",
    "2. Set the broadcaster to a frequency only you use, then add that frequency here.",
    "3. When the sensor powers the broadcaster, KOBA DMs you where it went off.",
    "",
    mine.length ? `Your frequencies: ${mine.map((m) => `**${m.frequency}**`).join(", ")}` : "You have no raid alerts yet.",
  ];
  const buttons = [button(cid("mn", "rfadd"), "Add a frequency", "check", ButtonStyle.Danger)];
  if (mine.length) buttons.push(button(cid("mn", "rfclear"), "Remove all", "cross"));
  return {
    embeds: [embed().setTitle(`${iconText("warning")}Raid alerts`).setDescription(lines.filter((l, n) => l || n > 0).join("\n"))],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons)],
  };
}

async function referView(guildId: string, userId: string) {
  const s = await getReferralSettings(guildId);
  if (!s.enabled) throw new UserError("off", "Referrals are off on this server.");
  const [code, top] = await Promise.all([myReferralCode(guildId, userId), referralLeaderboard(guildId)]);
  const reward = s.currencyId && s.ownerReward ? `\nYou get ${await money(s.currencyId, s.ownerReward)} each time a new member uses it.` : "";
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("link")}Referrals`)
        .setDescription(`Your code: **${code.code}**\nNew members open /menu → Referrals → **Use a friend's code**.${reward}\nUsed ${code.uses} time${code.uses === 1 ? "" : "s"}.`)
        .addFields({ name: "Top referrers", value: top.length ? top.slice(0, 10).map((c, n) => `**${n + 1}.** <@${c.ownerId}> · ${c.uses}`).join("\n") : "Nobody yet." }),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("mn", "refuse"), "Use a friend's code", "check", ButtonStyle.Danger))],
    allowedMentions: { parse: [] as [] },
  };
}

const rivalLine = (r: { challengerId: string; opponentId: string; challengerTag: string; opponentTag: string; challengerKills: number; opponentKills: number; target: number; status: string }) =>
  `**${r.challengerTag}** ${r.challengerKills} : ${r.opponentKills} **${r.opponentTag}** · first to ${r.target}${r.status === "pending" ? " · waiting for an answer" : ""}`;

async function rivalsView(guildId: string, userId: string) {
  const list = await myRivals(guildId, userId);
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("duel")}Rivals`)
        .setDescription(`Race another player: first to the kills on each other wins. Kills on the server count by themselves.\n\n${list.length ? list.map(rivalLine).join("\n") : "No rivalry right now."}`),
    ],
    components: [new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder().setCustomId(cid("mn", "rvpick")).setPlaceholder("Challenge a player"))],
  };
}

export async function handleMenuButton(i: ButtonInteraction, parts: string[]) {
  try {
    const guildId = i.guildId!;
    if (parts[1] === "bkin") return void (await i.showModal(bankModal("bkdep", "Put in the bank")));
    if (parts[1] === "bkout") return void (await i.showModal(bankModal("bkwd", "Take out of the bank")));
    if (parts[1] === "refuse") return void (await i.showModal(codeModal("refm", "Use a friend's code", "Their referral code")));
    if (parts[1] === "rfadd")
      return void (await i.showModal(
        new ModalBuilder()
          .setCustomId(cid("mn", "rfm"))
          .setTitle("Add a raid alert")
          .addComponents(row(new TextInputBuilder().setCustomId("freq").setLabel("RF frequency (1 to 9999)").setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(4))),
      ));
    if (parts[1] === "rfclear") {
      await removeRaidAlerts(guildId, i.user.id);
      return void (await i.update(await raidView(guildId, i.user.id)));
    }
    if (parts[1] === "unlink") {
      const { count } = await prisma.playerLink.deleteMany({ where: { guildId, discordId: i.user.id } });
      return void (await i.update({ embeds: [embed().setTitle("Unlinked").setDescription(count ? "Your gamertag is no longer linked here. Use /link to link again." : "You don't have a gamertag linked here.")], components: [] }));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleMenuUserSelect(i: UserSelectMenuInteraction, parts: string[]) {
  try {
    const target = i.users.first();
    if (!target) return;
    if (target.bot) throw new UserError("bot", "Pick a player, not a bot.");
    if (target.id === i.user.id) throw new UserError("self", "Pick someone else.");
    if (parts[1] === "payto") {
      return void (await i.showModal(
        new ModalBuilder()
          .setCustomId(cid("mn", "pay", target.id))
          .setTitle(`Pay ${target.username}`.slice(0, 45))
          .addComponents(
            row(new TextInputBuilder().setCustomId("currency").setLabel("Currency name").setStyle(TextInputStyle.Short).setMaxLength(40)),
            row(new TextInputBuilder().setCustomId("amount").setLabel("Amount").setStyle(TextInputStyle.Short).setMaxLength(12)),
          ),
      ));
    }
    if (parts[1] === "rvpick") {
      return void (await i.update({
        embeds: [embed().setTitle(`${iconText("duel")}Challenge ${target.username}`).setDescription("First to how many kills?")],
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(cid("mn", "rvk", target.id))
              .setPlaceholder("First to…")
              .addOptions([3, 5, 10].map((n) => ({ label: `${n} kills`, value: String(n) }))),
          ),
        ],
      }));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

/** Kills picked: post the challenge in the channel so the opponent sees it. */
export async function handleMenuSelect(i: StringSelectMenuInteraction, parts: string[]) {
  try {
    if (parts[1] !== "rvk" || !parts[2]) return;
    if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post the challenge in this channel. Try in another one.");
    const opponentId = parts[2];
    const r = await challengeRival(i.guildId!, i.user.id, opponentId, Number(i.values[0]));
    const msg = await i.channel.send({
      content: `<@${opponentId}>`,
      allowedMentions: { users: [opponentId] },
      embeds: [embed().setTitle(`${iconText("duel")}Rival challenge`).setDescription(`<@${i.user.id}> (**${r.challengerTag}**) challenges you (**${r.opponentTag}**): first to **${r.target}** kills on each other wins. Answer within 15 minutes.`)],
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("rv", "yes", r.id), "Accept", "check", ButtonStyle.Success), button(cid("rv", "no", r.id), "Decline", "cross"))],
    });
    await prisma.rival.update({ where: { id: r.id }, data: { channelId: msg.channelId, messageId: msg.id } });
    await i.update({ embeds: [embed().setDescription(`${iconText("check")}Challenge sent.`)], components: [] });
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleMenuModal(i: ModalSubmitInteraction, parts: string[]) {
  const guildId = i.guildId!;
  try {
    if (parts[1] === "pay" && parts[2]) {
      const name = i.fields.getTextInputValue("currency").trim();
      const amount = Number(i.fields.getTextInputValue("amount").replace(/[,\s]/g, ""));
      if (!Number.isInteger(amount) || amount < 1) throw new UserError("amount", "Type a whole number above 0.");
      const currency = await prisma.currency.findFirst({ where: { guildId, archived: false, name: { equals: name, mode: "insensitive" } } });
      if (!currency) throw new UserError("no_currency", `There's no currency called "${name}".`);
      const { from } = await transfer(currency.id, i.user.id, parts[2], amount);
      return void (await i.reply({ embeds: [embed().setDescription(`You sent ${currency.emoji} **${formatAmount(amount)} ${currency.name}** to <@${parts[2]}>. You have ${formatAmount(from.balance)} left.`)], ...PRIVATE, allowedMentions: { parse: [] } }));
    }
    if (parts[1] === "bkdep" || parts[1] === "bkwd") {
      const amount = Number(i.fields.getTextInputValue("amount").replace(/[,\s]/g, ""));
      if (!Number.isInteger(amount) || amount < 1) throw new UserError("amount", "Type a whole number above 0.");
      await moveBank(guildId, i.user.id, i.fields.getTextInputValue("currency"), parts[1] === "bkdep" ? amount : -amount);
      return void (await i.reply({ ...(await bankPanel(guildId, i.user.id)), ...PRIVATE }));
    }
    if (parts[1] === "redm") {
      const code = i.fields.getTextInputValue("code").trim();
      const r = await redeemVoucher(guildId, i.user.id, code);
      const got: string[] = [];
      if (r.currency && r.amount) got.push(await money(r.currency.id, r.amount));
      if (r.roleId) {
        const ok = await i.guild!.members.addRole({ user: i.user.id, role: r.roleId, reason: "Redeem code" }).then(() => true).catch(() => false);
        got.push(ok ? `the <@&${r.roleId}> role` : "a role I couldn't give you (ask staff)");
      }
      await audit(guildId, i.user.id, "voucher.redeem", code.toUpperCase());
      return void (await i.reply({ embeds: [embed().setTitle("Code redeemed").setDescription(got.length ? `You got ${got.join(" and ")}.` : "Done.")], ...PRIVATE, allowedMentions: { parse: [] } }));
    }
    if (parts[1] === "rfm") {
      const f = Number(i.fields.getTextInputValue("freq").trim());
      await addRaidAlert(guildId, i.user.id, f);
      await audit(guildId, i.user.id, "raidalert.add", String(f));
      const view = await raidView(guildId, i.user.id);
      return void (i.isFromMessage() ? await i.update(view) : await i.reply({ ...view, ...PRIVATE }));
    }
    if (parts[1] === "refm") {
      const member = await i.guild!.members.fetch(i.user.id);
      const r = await redeemReferral(guildId, i.user.id, i.fields.getTextInputValue("code").trim(), member.joinedAt);
      await audit(guildId, i.user.id, "referral.redeem", r.ownerId);
      const got = r.currency && r.newReward ? ` You got ${await money(r.currency.id, r.newReward)}.` : "";
      return void (await i.reply({ embeds: [embed().setDescription(`Code used. Thanks for joining through <@${r.ownerId}>!${got}`)], ...PRIVATE, allowedMentions: { parse: [] } }));
    }
  } catch (err) {
    await replyError(i, err);
  }
}
