import {
  ActionRowBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  Routes,
  TextInputBuilder,
  TextInputStyle,
  type ButtonBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type ModalSubmitInteraction,
} from "discord.js";
import { UserError, captureLayout, parseLayout, prisma, type ApiChannel, type ApiRole } from "@kobabot/core";
import { applyLayout } from "../layout";
import { PRIVATE, audit, button, cid, embed, replyError } from "../ui";

/**
 * /nuke: a full Discord reset, used before applying a template. Deletes every channel, category and
 * role KOBAbot can remove. Only the server owner (checked by id, not by permissions) can run it,
 * they must type the server name, and a backup of the whole layout is saved first as a template
 * named "Before nuke ..." that /nuke restore (or the Templates page) puts back.
 */

const BACKUP_PREFIX = "Before nuke";

function requireOwner(i: { guild: Guild | null; user: { id: string } }) {
  if (!i.guild || i.guild.ownerId !== i.user.id) throw new UserError("owner", "Only the server owner can use /nuke.");
}

async function latestBackup(guildId: string) {
  return prisma.guildTemplate.findFirst({ where: { guildId, name: { startsWith: BACKUP_PREFIX } }, orderBy: { createdAt: "desc" } });
}

export async function nukeCommand(i: ChatInputCommandInteraction) {
  requireOwner(i);
  if (i.options.getBoolean("restore")) return restore(i);
  await i.reply({
    embeds: [
      embed()
        .setTitle("Nuke this server?")
        .setDescription(
          [
            "This deletes **every channel, category and role** KOBAbot can remove, including this channel. Members stay, but they lose their roles.",
            "",
            "A backup of every role, category, channel and permission is saved first. Run `/nuke restore:True` (or use **Templates** in the dashboard) to rebuild it.",
            "",
            "To go ahead, press the button and type the server name.",
          ].join("\n"),
        ),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("nk", "ask"), "Nuke the server", "warning", ButtonStyle.Danger))],
    ...PRIVATE,
  });
}

export async function handleNukeButton(i: ButtonInteraction, parts: string[]) {
  try {
    requireOwner(i);
    if (parts[1] === "ask") {
      return void (await i.showModal(
        new ModalBuilder()
          .setCustomId(cid("nk", "go"))
          .setTitle("Type the server name to confirm")
          .addComponents(
            new ActionRowBuilder<TextInputBuilder>().addComponents(
              new TextInputBuilder().setCustomId("name").setLabel(i.guild!.name.slice(0, 45)).setStyle(TextInputStyle.Short).setMaxLength(100).setPlaceholder("Exactly as shown"),
            ),
          ),
      ));
    }
    if (parts[1] === "restore") return void (await restore(i));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleNukeModal(i: ModalSubmitInteraction, parts: string[]) {
  if (parts[1] !== "go") return;
  try {
    requireOwner(i);
    const guild = i.guild!;
    if (i.fields.getTextInputValue("name").trim() !== guild.name) throw new UserError("name", "That isn't the server name, so nothing was deleted.");
    await i.reply({ embeds: [embed().setDescription("Saving a backup, then wiping the server...")], ...PRIVATE });
    await nuke(guild, i.user.id);
  } catch (err) {
    await replyError(i, err);
  }
}

async function nuke(guild: Guild, ownerId: string) {
  // 1. Backup first. No readable backup, no wipe.
  const [roles, channels] = (await Promise.all([guild.client.rest.get(Routes.guildRoles(guild.id)), guild.client.rest.get(Routes.guildChannels(guild.id))])) as [ApiRole[], ApiChannel[]];
  const layout = captureLayout(guild.id, roles, channels);
  const name = `${BACKUP_PREFIX} ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;
  const backup = await prisma.guildTemplate.create({ data: { guildId: guild.id, name, description: "Saved automatically before /nuke.", layout, createdBy: ownerId } });
  await audit(guild.id, ownerId, "server.nuke", guild.id, { backupId: backup.id });

  // 2. Delete channels (children before categories), then roles KOBAbot sits above.
  await guild.channels.fetch();
  const all = [...guild.channels.cache.values()].filter((c) => !c.isThread());
  const ordered = [...all.filter((c) => c.type !== ChannelType.GuildCategory), ...all.filter((c) => c.type === ChannelType.GuildCategory)];
  let deletedChannels = 0;
  const failed: string[] = [];
  for (const c of ordered) {
    try {
      await c.delete(`/nuke by the server owner`);
      deletedChannels++;
    } catch {
      failed.push(`#${c.name}`);
    }
  }
  await guild.roles.fetch();
  const me = await guild.members.fetchMe();
  let deletedRoles = 0;
  for (const r of guild.roles.cache.values()) {
    if (r.id === guild.id || r.managed || r.position >= me.roles.highest.position) continue;
    try {
      await r.delete(`/nuke by the server owner`);
      deletedRoles++;
    } catch {
      failed.push(`@${r.name}`);
    }
  }

  // 3. One fresh channel with the restore button, so the server isn't left empty.
  const fresh = await guild.channels.create({ name: "general", type: ChannelType.GuildText, reason: "/nuke" });
  await fresh.send({
    content: `<@${ownerId}>`,
    allowedMentions: { users: [ownerId] },
    embeds: [
      embed()
        .setTitle("Server nuked")
        .setDescription(
          [
            `Deleted **${deletedChannels}** channels and categories and **${deletedRoles}** roles.`,
            failed.length ? `Couldn't delete ${failed.length}: ${failed.slice(0, 15).join(", ")}` : null,
            "",
            `Backup saved as **${name}**. Apply a template in the dashboard, or press Restore to rebuild what was here.`,
          ]
            .filter((x) => x !== null)
            .join("\n"),
        ),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("nk", "restore"), "Restore the backup", "backup"))],
  });
}

async function restore(i: ChatInputCommandInteraction | ButtonInteraction) {
  const guild = i.guild!;
  const backup = await latestBackup(guild.id);
  if (!backup) throw new UserError("no_backup", "There's no backup from /nuke on this server.");
  await i.reply({ embeds: [embed().setDescription(`Rebuilding from **${backup.name}**. This can take a few minutes.`)], ...PRIVATE });
  const report = await applyLayout(guild, parseLayout(backup.layout), { postPanels: false });
  await audit(guild.id, i.user.id, "server.nuke_restore", guild.id, { backupId: backup.id, created: report.created.length });
  await i
    .editReply({
      embeds: [
        embed()
          .setTitle("Backup restored")
          .setDescription(
            [`Created ${report.created.length}, already there ${report.skipped.length}.`, report.failed.length ? `Failed ${report.failed.length}: ${report.failed.slice(0, 10).join(", ")}` : null].filter(Boolean).join("\n"),
          ),
      ],
    })
    .catch(() => {});
}
