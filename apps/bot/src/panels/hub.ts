import { teamMenu } from "../team-travel";
import {
  ActionRowBuilder,
  ButtonStyle,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  type ButtonBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type RoleSelectMenuInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { FEATURES, UserError, featureBlock, featureInfo, getFeatureSettings, isFeatureId, prisma, setFeatureOn, setFeatureRoles, wipeViews, type SwitchId } from "@kobabot/core";
import { iconText, type IconName } from "../icons";
import { PLAYER_DESTINATIONS, opt, playerHubRows, type Destination } from "./hub-menu";
import { menuAction } from "./menu-actions";
import { buildLfgPanel } from "./lfg";
import { HUB_FEATURE } from "../feature-gate";
import { PRIVATE, audit, button, cid, dashboardUrl, embed, isStaff, linkButton, memberRoleIds, replyError } from "../ui";
import { buildPlayerPanel, handlePlayerButton } from "./player";
import { handleTicketButton } from "./tickets";
import { handlePassButton } from "./pass";
import { handleBountyButton } from "./rewards";
import { buildSetupPanel } from "./setup";
import { buildStaffPanel } from "./staff";
import { buildVerifyPanel } from "../onboarding";

/**
 * Role hubs. One dropdown per role opens every panel that role can use, so nobody has to
 * remember a command. The player hub hides features that are off or locked to other roles; the
 * owner hub holds feature switches, feature roles and every dashboard page.
 */

/** Dashboard pages the owner hub links to. Shared with /server config. */
export const CONFIG_PAGES: Record<string, { label: string; path: string }> = {
  shops: { label: "Shops and products", path: "/shops" },
  currencies: { label: "Currencies and economy", path: "/currencies" },
  kits: { label: "Items and kits", path: "/items" },
  killfeed: { label: "Killfeed", path: "/killfeed" },
  messages: { label: "Messages", path: "/messages" },
  announcements: { label: "Announcements", path: "/broadcasts" },
  lfg: { label: "Looking for group", path: "/lfg" },
  tickets: { label: "Support tickets", path: "/tickets" },
  giveaways: { label: "Giveaways", path: "/giveaways" },
  polls: { label: "Polls", path: "/polls" },
  roles: { label: "Self-assign roles", path: "/roles" },
  rewards: { label: "Referrals, codes and bounties", path: "/rewards" },
  staff: { label: "Staff", path: "/staff" },
  strikes: { label: "Strikes", path: "/strikes" },
  rankings: { label: "Rankings", path: "/rankings" },
  zones: { label: "ZORP and ORP", path: "/zones" },
  servers: { label: "Rust servers", path: "/servers" },
  games: { label: "Games", path: "/games" },
  templates: { label: "Server templates", path: "/templates" },
  backup: { label: "Backup and restore", path: "/backup" },
  sales: { label: "Shop sales", path: "/purchases" },
  onboarding: { label: "Onboarding and welcome", path: "/onboarding" },
  features: { label: "Feature switches", path: "/features" },
  settings: { label: "Settings", path: "/settings" },
};

const webUrl = (path: string) => {
  const base = process.env.WEB_URL?.replace(/\/+$/, "");
  return base ? base + path : null;
};

// ───────────── Player hub ─────────────

/** The private player hub: only the places this member can use right now. */
export async function playerHubView(guildId: string, roleIds: string[], staff: boolean) {
  const s = await getFeatureSettings(guildId);
  const open = PLAYER_DESTINATIONS.filter((d) => {
    const f = HUB_FEATURE[d.id];
    return !f || !featureBlock(s, f, roleIds, staff);
  });
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("player")}Player menu`)
        .setDescription(["Everything you can do here, in two menus. Only you see the replies.", "", "**Money, games and rewards**", ...open.filter((d) => d.group === "a").map((d) => `${iconText(d.icon)}${d.label}`), "", "**Me, community and support**", ...open.filter((d) => d.group === "b").map((d) => `${iconText(d.icon)}${d.label}`)].join("\n")),
    ],
    components: playerHubRows(open),
  };
}

export async function playerHubCommand(i: ChatInputCommandInteraction) {
  const staff = await isStaff(i.guildId!, i.member, i.memberPermissions);
  await i.reply({ ...(await playerHubView(i.guildId!, memberRoleIds(i.member), staff)), ...PRIVATE });
}

/** A hub pick runs the same code as the matching panel button. */
async function goTo(i: StringSelectMenuInteraction, dest: string) {
  // The panel handlers only read guild, member, user and reply/showModal, which a menu pick has too.
  const asButton = i as unknown as ButtonInteraction;
  const guildId = i.guildId!;
  switch (dest) {
    case "shop":
    case "bal":
    case "daily":
    case "bag":
    case "top":
    case "games":
    case "orp":
    case "strikes":
    case "link":
    case "roles":
    case "network":
      return handlePlayerButton(asButton, ["p", dest]);
    case "lfg":
      return void (await i.reply({ ...buildLfgPanel(), ...PRIVATE }));
    case "pay":
    case "redeem":
    case "rank":
    case "rivals":
    case "bank":
    case "playtime":
    case "unlink":
    case "refer":
    case "invites":
    case "raid":
      return menuAction(i, dest);
    case "tteam":
      return teamMenu(i);
    case "ticket":
      return handleTicketButton(asButton, ["tk", "open"]);
    case "pass":
      return handlePassButton(asButton, ["bp", "open"]);
    case "badges":
      return handlePassButton(asButton, ["bp", "badges"]);
    case "bounties":
      return handleBountyButton(asButton, ["bt", "list"]);
    case "market":
      return linkTo(i, "KOBA Marketplace", "Buy and sell with other players.", webUrl("/market"), "Open the marketplace");
    case "team":
      return linkTo(i, "Your clan", "Clans live on your KOBA account: make one, invite players, see your clan score.", webUrl("/me/clan"), "Open my clan");
    case "wipe": {
      const servers = await prisma.gameServer.findMany({ where: { guildId, enabled: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
      const wipes = await wipeViews(servers.map((s) => s.id));
      const rows = servers.map((s) => ({ ...s, wipe: wipes.find((w) => w.serverId === s.id) })).filter((s) => s.wipe);
      const text = rows.length ? rows.map((s) => `**${s.name}** · ${s.wipe!.wiped ? `wiped ${s.wipe!.wiped}` : "wipe date not known yet"}`).join("\n") : "No server has synced yet.";
      return void (await i.reply({ embeds: [embed().setTitle("Wipes").setDescription(text)], ...PRIVATE }));
    }
  }
}

async function linkTo(i: StringSelectMenuInteraction, title: string, text: string, url: string | null, label: string) {
  if (!url) return void (await i.reply({ embeds: [embed().setTitle(title).setDescription("The KOBA site address isn't set up yet.")], ...PRIVATE }));
  await i.reply({ embeds: [embed().setTitle(title).setDescription(text)], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(url, label))], ...PRIVATE });
}

// ───────────── Owner hub ─────────────

const OWNER_DESTINATIONS: Omit<Destination, "group">[] = [
  { id: "features", label: "Feature switches", icon: "setup", description: "Turn features on or off and lock them to roles." },
  { id: "setup", label: "Setup wizard", icon: "setup", description: "What's done and what's next." },
  { id: "post", label: "Post panels", icon: "post", description: "Post the player, staff and support panels here." },
  ...Object.entries(CONFIG_PAGES)
    .filter(([k]) => k !== "features" && k !== "sales")
    .map(([k, p]) => ({ id: `dash:${k}`, label: p.label, icon: "dashboard" as IconName, description: "Open on the dashboard." })),
];

export function ownerHubView() {
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("setup")}Owner panel`)
        .setDescription("Everything you manage, in one menu. Only people with Manage Server can use it.\n\nFeature switches and roles work right here in Discord; the rest opens the matching dashboard page."),
    ],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder().setCustomId(cid("hub", "own")).setPlaceholder("Pick what to manage").addOptions(OWNER_DESTINATIONS.slice(0, 25).map(opt)),
      ),
    ],
  };
}

function requireManager(i: { memberPermissions: { has(p: bigint): boolean } | null }) {
  if (!i.memberPermissions?.has(1n << 5n)) throw new UserError("not_owner", "Only people with Manage Server can do this.");
}

async function ownerGo(i: StringSelectMenuInteraction, dest: string) {
  const guildId = i.guildId!;
  if (dest === "features") return void (await i.reply({ ...(await featuresView(guildId)), ...PRIVATE }));
  if (dest === "setup") return void (await i.reply({ ...(await buildSetupPanel(guildId)), ...PRIVATE }));
  if (dest === "post") {
    return void (await i.reply({
      embeds: [embed().setTitle("Post panels").setDescription("Posts a panel in this channel for everyone to use.")],
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          button(cid("hub", "post", "player"), "Player panel", "player", ButtonStyle.Danger),
          button(cid("hub", "post", "staff"), "Staff panel", "staff"),
          button(cid("hub", "post", "owner"), "Owner panel", "setup"),
          button(cid("hub", "post", "verify"), "Verify (captcha)", "check"),
        ),
      ],
      ...PRIVATE,
    }));
  }
  if (dest.startsWith("dash:")) {
    const p = CONFIG_PAGES[dest.slice(5)];
    if (!p) return;
    const url = dashboardUrl(guildId, p.path);
    if (!url) return void (await i.reply({ embeds: [embed().setTitle(p.label).setDescription("The dashboard address isn't set up yet.")], ...PRIVATE }));
    await i.reply({ embeds: [embed().setTitle(p.label).setDescription("Open this in the dashboard.")], components: [new ActionRowBuilder<ButtonBuilder>().addComponents(linkButton(url, `Open ${p.label}`.slice(0, 80)))], ...PRIVATE });
  }
}

// ───────────── Feature switches ─────────────

export async function featuresView(guildId: string, notice?: string) {
  const s = await getFeatureSettings(guildId);
  const lines = FEATURES.map((f) => {
    const on = !s.off.includes(f.id);
    const roles = s.roles[f.id];
    return `${iconText(on ? "check" : "cross")}**${f.name}** ${on ? "on" : "off"}${roles?.length ? ` · only ${roles.map((r) => `<@&${r}>`).join(", ")}` : ""}`;
  });
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("setup")}Feature switches`)
        .setDescription([notice ? `${iconText("check")}${notice}\n` : "", "Pick a feature in the first menu to turn it on or off. Pick one in the second menu to choose which roles may use it. No roles means everyone; staff always can.", "", ...lines].join("\n")),
    ],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("hub", "fs"))
          .setPlaceholder("Turn a feature on or off")
          .addOptions(FEATURES.map((f) => ({ label: `${f.name}: ${s.off.includes(f.id) ? "off, turn on" : "on, turn off"}`.slice(0, 100), value: f.id, description: f.description.slice(0, 100) }))),
      ),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("hub", "fr"))
          .setPlaceholder("Choose who can use a feature")
          .addOptions(FEATURES.map((f) => ({ label: f.name, value: f.id, description: s.roles[f.id]?.length ? `${s.roles[f.id]!.length} role(s) only` : "Everyone" }))),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

async function featureRolesView(guildId: string, id: SwitchId) {
  const s = await getFeatureSettings(guildId);
  const current = s.roles[id] ?? [];
  const f = featureInfo(id);
  return {
    embeds: [embed().setTitle(`Who can use ${f.name}`).setDescription("Pick the roles that may use it. Clear every role to open it to everyone. Staff always can.")],
    components: [
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
        new RoleSelectMenuBuilder().setCustomId(cid("hub", "frs", id)).setPlaceholder("Everyone").setMinValues(0).setMaxValues(10).setDefaultRoles(current.slice(0, 10)),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("hub", "fback"), "Back to switches", "setup")),
    ],
    allowedMentions: { parse: [] },
  };
}

// ───────────── Handlers ─────────────

export async function handleHubSelect(i: StringSelectMenuInteraction, parts: string[]) {
  try {
    const action = parts[1];
    const value = i.values[0] ?? "";
    if (action === "go") return void (await goTo(i, value));
    requireManager(i);
    if (action === "own") return void (await ownerGo(i, value));
    if (!isFeatureId(value)) return;
    if (action === "fs") {
      const s = await getFeatureSettings(i.guildId!);
      const on = await setFeatureOn(i.guildId!, value, s.off.includes(value));
      await audit(i.guildId!, i.user.id, on ? "feature.on" : "feature.off", value);
      return void (await i.update(await featuresView(i.guildId!, `${featureInfo(value).name} is now ${on ? "on" : "off"}.`)));
    }
    if (action === "fr") return void (await i.update(await featureRolesView(i.guildId!, value)));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleHubRoleSelect(i: RoleSelectMenuInteraction, parts: string[]) {
  try {
    requireManager(i);
    const id = parts[2] ?? "";
    if (parts[1] !== "frs" || !isFeatureId(id)) return;
    const roles = [...i.roles.keys()].filter((r) => r !== i.guildId);
    await setFeatureRoles(i.guildId!, id, roles);
    await audit(i.guildId!, i.user.id, "feature.roles", id, { roles });
    await i.update(await featuresView(i.guildId!, roles.length ? `${featureInfo(id).name} is now only for the roles you picked.` : `${featureInfo(id).name} is open to everyone.`));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleHubButton(i: ButtonInteraction, parts: string[]) {
  try {
    requireManager(i);
    if (parts[1] === "fback") return void (await i.update(await featuresView(i.guildId!)));
    if (parts[1] === "post") {
      if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
      if (parts[2] === "player") await i.channel.send(buildPlayerPanel(i.guild!.name));
      else if (parts[2] === "staff") await i.channel.send(buildStaffPanel());
      else if (parts[2] === "owner") await i.channel.send(ownerHubView());
      else if (parts[2] === "verify") await i.channel.send(buildVerifyPanel(i.guild!.name));
      else return;
      await i.reply({ embeds: [embed().setDescription(`${iconText("check")}Panel posted.`)], ...PRIVATE });
    }
  } catch (err) {
    await replyError(i, err);
  }
}
