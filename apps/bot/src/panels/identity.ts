import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type ButtonInteraction, type ChatInputCommandInteraction } from "discord.js";
import { type IdentityChallengeView, UserError, accountIdOfDiscord, cancelIdentityChallenge, currentIdentityChallenge, identitiesOf, platformLabel, prisma, startIdentityChallenge } from "@kobabot/core";
import { linkInGuild } from "../identity";
import { PRIVATE, button, cid, embed, linkButton, replyError } from "../ui";

/**
 * Verifying a gamertag from Discord: the same central KOBA identity and the same random Quick Chat challenge as the
 * site and the apps (core/src/identity.ts). Once verified, every KOBA Discord server links the player by itself.
 */

/** The Link button and /link: a player who is already verified on KOBA is linked here without typing anything. */
export async function linkFromIdentity(i: ButtonInteraction | ChatInputCommandInteraction): Promise<boolean> {
  const ids = await identitiesOf(await accountIdOfDiscord(i.user.id));
  if (!ids.length || !i.guild) return false;
  await i.deferReply(PRIVATE);
  await linkInGuild(i.guild, i.user.id);
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId: i.guild.id, discordId: i.user.id } } });
  const list = ids.map((x) => `**${x.name}** · ${platformLabel(x.platform)}`).join("\n");
  await i.editReply({
    embeds: [embed().setTitle("You're verified on KOBA").setDescription(`${list}\n\nYou're linked here as **${link?.gamertag ?? ids[0]!.name}**. Every KOBA server, app and the store already know it's you.`)],
    components: accountRow(),
  });
  return true;
}

function accountRow() {
  const base = process.env.WEB_URL?.replace(/\/+$/, "");
  return base ? [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(`${base}/me/profile#linked-accounts`, "Linked accounts", "link"))] : [];
}

/** Buttons under "Linked" for a typed (not yet proven) gamertag. */
export function verifyRow() {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    button(cid("idv", "xbox"), "Verify Xbox", "check", ButtonStyle.Danger),
    button(cid("idv", "psn"), "Verify PlayStation", "check", ButtonStyle.Danger),
  );
}

export const UNVERIFIED_NOTE = "Prove it's you once and every KOBA server, app and the store will know you: press Verify and do a short in-game challenge.";

function challengeView(c: IdentityChallengeView) {
  const until = Math.floor(c.expiresAt.getTime() / 1000);
  const steps = c.steps.map((s, n) => `${s.done ? "~~" : ""}${n + 1}. **${s.label}** (${s.group})${s.done ? "~~" : ""}`).join("\n");
  const head =
    c.status === "verified"
      ? `Verified. **${c.name}** is now saved on your KOBA account.`
      : c.status === "pending"
        ? `On **${c.server}**, as **${c.name}** (${platformLabel(c.platform)}), send these Quick Chat messages in this order. Ends <t:${until}:R>.`
        : (c.reason ?? "This challenge has ended.");
  const e = embed()
    .setTitle(c.status === "verified" ? "Gamertag verified" : "Verify your gamertag")
    .setDescription([head, "", c.status === "pending" ? steps : "", c.status === "pending" ? "\nA different Quick Chat in between starts the list again. Press Check when you're done." : ""].join("\n").trim());
  const row = new ActionRowBuilder<ButtonBuilder>();
  if (c.status === "pending") row.addComponents(button(cid("idv", "check"), "Check", "check", ButtonStyle.Danger), button(cid("idv", "cancel"), "Cancel", "cross"));
  else if (c.status !== "verified") row.addComponents(button(cid("idv", c.platform), "Try again", "check", ButtonStyle.Danger));
  return { embeds: [e], components: row.components.length ? [row] : [] };
}

export async function handleIdentityButton(i: ButtonInteraction, parts: string[]) {
  const action = parts[1];
  try {
    if (action === "check" || action === "cancel") {
      await i.deferUpdate();
      const account = await accountIdOfDiscord(i.user.id);
      if (action === "cancel") await cancelIdentityChallenge(account);
      const c = await currentIdentityChallenge(account);
      if (!c) return void (await i.editReply({ embeds: [embed().setDescription("No challenge yet.")], components: [] }));
      if (c.status === "verified" && i.guild) await linkInGuild(i.guild, i.user.id);
      return void (await i.editReply(challengeView(c)));
    }
    if (action !== "xbox" && action !== "psn") return;
    await i.deferReply(PRIVATE);
    const guildId = i.guildId!;
    const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: i.user.id } } });
    if (!link) throw new UserError("no_link", "Link your gamertag first with the Link button.");
    const server = await prisma.gameServer.findFirst({ where: { guildId, enabled: true, lastSyncAt: { gte: new Date(Date.now() - 30 * 60_000) } }, orderBy: { lastSyncAt: "desc" }, select: { id: true } });
    if (!server) throw new UserError("no_server", "None of this server's game servers is online with KOBA right now. Try again later, or verify on the KOBA site.");
    const c = await startIdentityChallenge(await accountIdOfDiscord(i.user.id), { platform: action, name: link.gamertag, serverId: server.id, source: "discord" });
    await i.editReply(challengeView(c));
  } catch (err) {
    await replyError(i, err);
  }
}
