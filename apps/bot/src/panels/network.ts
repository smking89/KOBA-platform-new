import { ActionRowBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, type ButtonBuilder, type ButtonInteraction, type ChatInputCommandInteraction, type ModalSubmitInteraction } from "discord.js";
import { UserError, exchangeNetwork, networkBalances, networksFor, voteOnInvite } from "@kobabot/core";
import { PRIVATE, audit, button, cid, dashboardUrl, embed, formatAmount, linkButton } from "../ui";

/** Partner networks: players exchange and see the shared balance (/me network); admins approve invites (/server network). */

type Repliable = ChatInputCommandInteraction | ButtonInteraction;

export async function playerNetworkView(guildId: string, userId: string, notice?: string) {
  const bals = await networkBalances(guildId, userId);
  if (!bals.length) throw new UserError("none", "This server isn't in a partner network.");
  const lines = bals.map(
    (b) =>
      `**${b.network.name}** · ${b.currency.emoji} **${formatAmount(b.balance)} ${b.currency.name}**\n` +
      (b.local ? `1 ${b.currency.name} = ${formatAmount(b.rate)} ${b.local.emoji} ${b.local.name} here. Spend it in any partner server's shops and games, or send it with /menu → Pay a player.` : ""),
  );
  return {
    embeds: [embed().setTitle("Partner network").setDescription([notice ? `**${notice}**\n` : "", ...lines].join("\n\n").trim())],
    components: bals
      .filter((b) => b.local)
      .slice(0, 5)
      .map((b) =>
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          button(cid("nw", "x", b.network.id, "in"), `${b.local!.name} → ${b.currency.name}`.slice(0, 80), "refund", ButtonStyle.Success),
          button(cid("nw", "x", b.network.id, "out"), `${b.currency.name} → ${b.local!.name}`.slice(0, 80), "refund"),
        ),
      ),
  };
}

export async function adminNetworkView(guildId: string) {
  const nets = await networksFor(guildId);
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  const parts = nets.map(({ member, network, currency, members, pending }) => {
    if (member.status !== "active") return `**${network.name}** · you're invited${member.status === "approved" ? ". Accept on the dashboard." : ", waiting for every member to approve."}`;
    const waiting = pending.filter((p) => p.status === "invited" && !p.approvals.includes(guildId));
    for (const p of waiting.slice(0, 4)) if (rows.length < 4) rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("nw", "ok", p.id), `Approve ${p.name}`.slice(0, 80), "check", ButtonStyle.Success), button(cid("nw", "no", p.id), `Block ${p.name}`.slice(0, 80), "cross", ButtonStyle.Danger)));
    return [
      `**${network.name}** · ${currency.emoji} ${currency.name} · you link at 1 = ${member.rate}`,
      `Members: ${members.map((m) => m.name).join(", ")}`,
      pending.length ? `Invited: ${pending.map((p) => `${p.name} (${p.status === "approved" ? "approved, waiting for them" : `${p.approvals.length}/${members.length} approved`})`).join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  });
  const url = dashboardUrl(guildId, "/networks");
  if (url) rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(url, "Create, invite or leave", "dashboard")));
  return {
    embeds: [embed().setTitle("Partner networks").setDescription(parts.join("\n\n") || "Not in a network yet. Partner servers can share one currency: create a network on the dashboard and invite them.")],
    components: rows,
  };
}

export async function networkCommand(i: ChatInputCommandInteraction, who: "player" | "admin") {
  await i.reply({ ...(who === "player" ? await playerNetworkView(i.guildId!, i.user.id) : await adminNetworkView(i.guildId!)), ...PRIVATE });
}

export async function handleNetworkButton(i: ButtonInteraction, parts: string[]) {
  const [, action, id, dir] = parts;
  if (action === "x") {
    const modal = new ModalBuilder()
      .setCustomId(cid("nw", "xm", id!, dir!))
      .setTitle("Exchange")
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("n").setLabel(dir === "in" ? "Network coins to buy" : "Network coins to sell").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(9)));
    return void (await i.showModal(modal));
  }
  if (!i.memberPermissions?.has("ManageGuild")) throw new UserError("perm", "Only admins can approve network invites.");
  const r = await voteOnInvite(id!, i.guildId!, action === "ok");
  await audit(i.guildId!, i.user.id, action === "ok" ? "network.approve" : "network.block", r.guildId);
  await i.update(await adminNetworkView(i.guildId!));
}

export async function handleNetworkModal(i: ModalSubmitInteraction, parts: string[]) {
  const [, , id, dir] = parts;
  const n = Number(i.fields.getTextInputValue("n").replace(/[ ,]/g, ""));
  const r = await exchangeNetwork(id!, i.guildId!, i.user.id, dir === "out" ? "out" : "in", n);
  const cost = `${formatAmount(r.n * r.rate)} ${r.local.name}`;
  const got = `${formatAmount(r.n)} ${r.mirror.name}`;
  const payload = await playerNetworkView(i.guildId!, i.user.id, dir === "out" ? `Swapped ${got} for ${cost}.` : `Swapped ${cost} for ${got}.`);
  if (i.isFromMessage()) await i.update(payload);
  else await i.reply({ ...payload, ...PRIVATE });
}

export type { Repliable };
