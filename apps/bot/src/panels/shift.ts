import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { UserError, clockIn, clockOut, issueStrike, prisma, staffEarnings, staffRoleLabel, strikeLabel } from "@kobabot/core";
import { iconText } from "../icons";
import { PRIVATE, audit, cid, embed, isStaff, linkButton, replyError } from "../ui";

/**
 * Clock in / out and strikes from the Staff panel. Clocking works for anyone the owner put on the
 * staff (dashboard, Staff); strikes need KOBAbot staff (Manage Server or a staff role).
 */

function money(cents: number, currency = "usd") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
}

function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

function staffPageUrl(guildId: string) {
  const base = process.env.WEB_URL;
  return base ? `${base.replace(/\/+$/, "")}/me/${guildId}/staff` : null;
}

async function shiftSummary(guildId: string, discordId: string) {
  const member = await prisma.staffMember.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!member || member.status !== "active") throw new UserError("not_staff", "You aren't on the staff here. The owner adds staff in the dashboard.");
  const settings = await prisma.staffSettings.findUnique({ where: { guildId } });
  const e = await staffEarnings(member.id);
  const lines = [`**${staffRoleLabel(member.role)}** · ${member.paid ? "Paid" : "Volunteer"}`];
  if (e.open) lines.push(`${iconText("clock")}Clocked in for **${hours(e.open.minutesSoFar)}**. Shift ends <t:${Math.floor(e.open.endsAt.getTime() / 1000)}:t>.`);
  else lines.push("Not clocked in.");
  lines.push(`This week: **${hours(e.week.minutes)}** worked${member.payType === "active" ? `, ${hours(e.week.activeMinutes)} on the server` : ""}.`);
  if (member.paid) lines.push(`Earned this week: **${money(e.week.earnedCents, settings?.currency)}**`);
  const url = staffPageUrl(guildId);
  return {
    embeds: [embed().setTitle(`${iconText("staff")}My shift`).setDescription(lines.join("\n"))],
    components: url ? [new ActionRowBuilder<ReturnType<typeof linkButton>>().addComponents(linkButton(url, "Staff page: rules, assignments, pay", "dashboard"))] : [],
  };
}

export async function handleShiftButton(i: ButtonInteraction, parts: string[]) {
  const action = parts[1];
  const guildId = i.guildId!;
  try {
    if (action === "in") {
      await clockIn(guildId, i.user.id);
      await audit(guildId, i.user.id, "staff.clock_in", i.user.id);
      return void (await i.reply({ ...(await shiftSummary(guildId, i.user.id)), ...PRIVATE }));
    }
    if (action === "out") {
      const shift = await clockOut(guildId, i.user.id);
      await audit(guildId, i.user.id, "staff.clock_out", i.user.id, { minutes: shift.minutes });
      return void (await i.reply({ ...(await shiftSummary(guildId, i.user.id)), ...PRIVATE }));
    }
    if (action === "me") return void (await i.reply({ ...(await shiftSummary(guildId, i.user.id)), ...PRIVATE }));
    if (action === "strike") {
      if (!(await isStaff(guildId, i.member, i.memberPermissions))) throw new UserError("not_staff", "Only staff can give strikes.");
      const row = (t: TextInputBuilder) => new ActionRowBuilder<TextInputBuilder>().addComponents(t);
      return void (await i.showModal(
        new ModalBuilder()
          .setCustomId(cid("sh", "strikem"))
          .setTitle("Give a strike")
          .addComponents(
            row(new TextInputBuilder().setCustomId("gamertag").setLabel("Gamertag").setStyle(TextInputStyle.Short).setMaxLength(32).setPlaceholder("Exactly as shown in-game")),
            row(new TextInputBuilder().setCustomId("reason").setLabel("Reason (the player sees this)").setStyle(TextInputStyle.Paragraph).setMaxLength(500)),
            row(new TextInputBuilder().setCustomId("proof").setLabel("Proof: clip or screenshot link, or chat log").setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(false)),
          ),
      ));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleShiftModal(i: ModalSubmitInteraction, parts: string[]) {
  if (parts[1] !== "strikem") return;
  const guildId = i.guildId!;
  try {
    if (!(await isStaff(guildId, i.member, i.memberPermissions))) throw new UserError("not_staff", "Only staff can give strikes.");
    const s = await issueStrike(guildId, i.user.id, { gamertag: i.fields.getTextInputValue("gamertag"), reason: i.fields.getTextInputValue("reason"), proof: i.fields.getTextInputValue("proof") });
    await audit(guildId, i.user.id, "strike.issue", s.gamertag, { level: s.level, strikeId: s.id });
    const what = s.level === 3 ? (s.banState === "ban" ? "Third strike: KOBAbot is banning them on every server." : "Third strike. Auto-ban is off, so ban them yourself if needed.") : s.level === 2 ? "Second strike. The next one is a ban." : "First strike: a warning.";
    await i.reply({ embeds: [embed().setTitle(`${iconText("warning")}${strikeLabel(s.level)} for ${s.gamertag}`).setDescription(`${what}\nThey can see it and appeal on their KOBA page.`)], ...PRIVATE });
  } catch (err) {
    await replyError(i, err);
  }
}
