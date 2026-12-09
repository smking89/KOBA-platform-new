import {
  ActionRowBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  type ButtonBuilder,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { PREBUILT_TEMPLATES, UserError, canUseTemplate, enqueueJob, getPrebuiltTemplate, layoutSize, prisma } from "@kobabot/core";
import { icon, iconText } from "../icons";
import { PRIVATE, button, cid, dashboardUrl, embed, linkButton, replyError } from "../ui";
import { buildPlayerPanel } from "./player";
import { buildStaffPanel } from "./staff";

/**
 * The Setup wizard for owners on first install. It shows what's done and what's next, and
 * links to the dashboard for the parts that need a form.
 */
export async function buildSetupPanel(guildId: string) {
  const [servers, currencies, shops, guild] = await Promise.all([
    prisma.gameServer.count({ where: { guildId, enabled: true } }),
    prisma.currency.count({ where: { guildId, archived: false } }),
    prisma.shop.findMany({ where: { guildId, system: false }, select: { panelMessageId: true, _count: { select: { items: true } } } }),
    prisma.guild.findUnique({ where: { id: guildId } }),
  ]);
  const step = (done: boolean, text: string) => `${done ? iconText("check") : iconText("clock")}${done ? `~~${text}~~` : `**${text}**`}`;
  const steps = [
    step(servers > 0, "Connect your RCE server (dashboard → Servers)"),
    step(currencies > 0, "Create a currency (dashboard → Money)"),
    step(shops.some((s) => s._count.items > 0), "Build a shop and add items (dashboard → Shops)"),
    step(shops.some((s) => s.panelMessageId), "Post a shop panel"),
    step(!!guild?.linkRoleId && (guild?.staffRoleIds.length ?? 0) > 0, "Pick staff roles and a link role (dashboard → Settings)"),
  ];
  const done = steps.filter((s) => s.includes("~~")).length;
  const url = dashboardUrl(guildId);
  const row1 = new ActionRowBuilder<ButtonBuilder>();
  if (url) row1.addComponents(linkButton(url, "Open dashboard", "dashboard"));
  row1.addComponents(button(cid("su", "tpl"), "Apply a server template", "template", ButtonStyle.Danger), button(cid("su", "refresh"), "Refresh", "refund"));
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("setup")}Set up KOBAbot`)
        .setDescription(`${done} of ${steps.length} done.\n\n${steps.join("\n")}\n\nOnly people with Manage Server can use these buttons.`),
    ],
    components: [
      row1,
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("su", "post", "player"), "Post player panel here", "post"),
        button(cid("su", "post", "staff"), "Post staff panel here", "staff"),
      ),
    ],
  };
}

function requireOwner(i: ButtonInteraction | StringSelectMenuInteraction) {
  if (!i.memberPermissions?.has(1n << 5n)) throw new UserError("not_owner", "Only people with Manage Server can do this.");
}

export async function handleSetupButton(i: ButtonInteraction, parts: string[]) {
  try {
    requireOwner(i);
    const action = parts[1];
    if (action === "refresh") {
      await i.deferUpdate();
      await i.editReply(await buildSetupPanel(i.guildId!));
      return;
    }
    if (action === "post") {
      if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
      await i.channel.send(parts[2] === "staff" ? buildStaffPanel() : buildPlayerPanel(i.guild!.name));
      await i.reply({ embeds: [embed().setDescription(`${iconText("check")}Panel posted.`)], ...PRIVATE });
      return;
    }
    if (action === "tpl") {
      const templates = PREBUILT_TEMPLATES.filter((t) => canUseTemplate(t, i.guildId!));
      await i.reply({
        embeds: [embed().setTitle("Server templates").setDescription("Pick a template to see what it adds. Nothing is deleted: roles and channels you already have are kept.")],
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(cid("su", "pick"))
              .setPlaceholder("Choose a template")
              .addOptions(templates.map((t) => ({ label: t.name, value: t.id, description: t.audience.slice(0, 100), ...(icon("template") ? { emoji: icon("template") } : {}) }))),
          ),
        ],
        ...PRIVATE,
      });
      return;
    }
    if (action === "apply") {
      const t = getPrebuiltTemplate(parts[2]!);
      if (!t || !canUseTemplate(t, i.guildId!)) throw new UserError("no_template", "That template isn't available here.");
      await i.deferUpdate();
      await enqueueJob(i.guildId!, "APPLY_TEMPLATE", { templateId: t.id, postPanels: true }, i.user.id);
      await i.editReply({ embeds: [embed().setTitle(`${iconText("clock")}Applying ${t.name}`).setDescription("KOBAbot is building your roles and channels. This takes a minute. You'll see the result in the dashboard under Templates.")], components: [] });
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleSetupSelect(i: StringSelectMenuInteraction) {
  try {
    requireOwner(i);
    const t = getPrebuiltTemplate(i.values[0]!);
    if (!t || !canUseTemplate(t, i.guildId!)) throw new UserError("no_template", "That template isn't available here.");
    const size = layoutSize(t.layout);
    const roles = t.layout.roles.map((r) => r.name).join(", ");
    await i.update({
      embeds: [
        embed()
          .setTitle(t.name)
          .setDescription(`${t.description}\n\n**${size.roles} roles:** ${roles}\n**${size.categories} categories, ${size.channels} channels**, with panels posted where they fit.\n\nExisting roles and channels with the same name are kept as they are.`),
      ],
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          button(cid("su", "apply", t.id), `Apply ${t.name}`.slice(0, 80), "check", ButtonStyle.Danger),
          button(cid("su", "tpl"), "Pick another", "template"),
        ),
      ],
    });
  } catch (err) {
    await replyError(i, err);
  }
}
