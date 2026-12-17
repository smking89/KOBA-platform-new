import { ActionRowBuilder, ButtonStyle, UserSelectMenuBuilder, type ButtonBuilder, type ButtonInteraction, type StringSelectMenuInteraction, type UserSelectMenuInteraction } from "discord.js";
import { UserError, teamCheck, teamTeleport, type TeamDeps, type TeamMode } from "@kobabot/core";
import { iconText } from "./icons";
import { position } from "./positions";
import { sendCommand } from "./rcon/manager";
import { hasRole } from "./travel";
import { PRIVATE, button, cid, embed, replyError } from "./ui";

/**
 * Team teleport and team summon from /menu (core/src/team-travel.ts). Summon asks the clanmate by DM
 * with Accept and Decline; the request lives in the button id and runs out after SUMMON_SEC.
 */

const SUMMON_SEC = 60;

function deps(i: { client: ButtonInteraction["client"] }): TeamDeps {
  return {
    send: (serverId, cmd) => sendCommand(serverId, cmd),
    position: (serverId, player) => position(serverId, player),
    hasRole: (guildId, discordId, roleId) => hasRole(i.client, guildId, discordId, roleId),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}

/** /menu → Team teleport. */
export async function teamMenu(i: StringSelectMenuInteraction) {
  await i.reply({
    embeds: [
      embed()
        .setTitle(`${iconText("player")}Team teleport`)
        .setDescription(
          [
            "**Go to** teleports you to a clanmate.",
            "**Summon** asks a clanmate to come to you. They get a message to accept.",
            "",
            "You both need to be linked and online on the same server. A PvP fight a moment ago (Combat Lock) blocks it.",
          ].join("\n"),
        ),
    ],
    components: [
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder().setCustomId(cid("tt", "go")).setPlaceholder("Go to a clanmate")),
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder().setCustomId(cid("tt", "sum")).setPlaceholder("Summon a clanmate")),
    ],
    ...PRIVATE,
  });
}

export async function handleTeamUserSelect(i: UserSelectMenuInteraction, parts: string[]) {
  try {
    const guildId = i.guildId!;
    const other = i.values[0];
    if (!other) return void (await i.deferUpdate());
    if (parts[1] === "go") {
      await i.deferReply(PRIVATE);
      const text = await teamTeleport(guildId, i.user.id, other, "go", deps(i));
      return void (await i.editReply({ embeds: [embed().setDescription(`${iconText("check")}${text}`)] }));
    }
    if (parts[1] === "sum") {
      const { them } = await teamCheck(guildId, i.user.id, other, "summon", deps(i).hasRole);
      const until = Math.floor(Date.now() / 1000) + SUMMON_SEC;
      const member = await i.guild!.members.fetch(other).catch(() => null);
      const dm = await member
        ?.send({
          embeds: [
            embed()
              .setTitle(`${iconText("player")}Summon from ${i.user.displayName}`)
              .setDescription(`<@${i.user.id}> wants you to teleport to them in **${i.guild!.name}**. Stand still after you accept. Runs out <t:${until}:R>.`),
          ],
          components: [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              button(cid("tt", "acc", guildId, i.user.id, String(until)), "Accept", "check", ButtonStyle.Success),
              button(cid("tt", "no", guildId, i.user.id, String(until)), "Decline", "cross"),
            ),
          ],
        })
        .catch(() => null);
      if (!dm) throw new UserError("dm", `Couldn't message **${them.gamertag}**. They may have DMs from server members turned off.`);
      return void (await i.reply({ embeds: [embed().setDescription(`Summon sent to **${them.gamertag}**. They have ${SUMMON_SEC}s to accept.`)], ...PRIVATE }));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

/** Accept or Decline on the summon DM: kb:tt:acc|no:<guildId>:<fromUserId>:<until>. */
export async function handleTeamButton(i: ButtonInteraction, parts: string[]) {
  try {
    const [, action, guildId, fromId, until] = parts as [string, TeamMode | "acc" | "no", string, string, string];
    if (Date.now() / 1000 > Number(until)) return void (await i.update({ embeds: [embed().setDescription("That summon ran out.")], components: [] }));
    if (action === "no") {
      await i.update({ embeds: [embed().setDescription("Summon declined.")], components: [] });
      const from = await i.client.users.fetch(fromId).catch(() => null);
      await from?.send({ embeds: [embed().setDescription(`<@${i.user.id}> declined your summon.`)] }).catch(() => {});
      return;
    }
    await i.update({ embeds: [embed().setDescription("Teleporting you... stand still.")], components: [] });
    const result = await teamTeleport(guildId, fromId, i.user.id, "summon", deps(i)).then(
      (text) => ({ ok: true, text }),
      (e: unknown) => ({ ok: false, text: e instanceof UserError ? e.message : "Something went wrong with the teleport." }),
    );
    await i.editReply({ embeds: [embed().setDescription(`${iconText(result.ok ? "check" : "cross")}${result.ok ? "You were teleported to your clanmate." : result.text}`)] });
    const from = await i.client.users.fetch(fromId).catch(() => null);
    await from?.send({ embeds: [embed().setDescription(result.ok ? `${iconText("check")}${result.text}` : `${iconText("cross")}Summon failed: ${result.text}`)] }).catch(() => {});
  } catch (err) {
    await replyError(i, err);
  }
}
