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
  type Guild,
  type ModalSubmitInteraction,
} from "discord.js";
import {
  UserError,
  closeLfgPost,
  createLfgPost,
  expireLfgPosts,
  getLfgSettings,
  joinLfgPost,
  leaveLfgPost,
  myLfgPosts,
  openLfgPosts,
  setLfgMessage,
} from "@kobabot/core";
import { iconText } from "../icons";
import { PRIVATE, button, cid, embed, isStaff, replyError } from "../ui";

/** Looking for group: a panel with Create / Browse / My groups, and one message per group with Join / Leave / Close. */

type Post = Awaited<ReturnType<typeof openLfgPosts>>[number];

export function buildLfgPanel() {
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("lfg")}Looking for group`)
        .setDescription(
          ["Find people to play with.", "", "**Create** post what you're doing and how many you need.", "**Browse** see open groups and join one.", "**My groups** close a group you made."].join("\n"),
        ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("lfg", "new"), "Create", "lfg", ButtonStyle.Danger),
        button(cid("lfg", "browse"), "Browse", "top"),
        button(cid("lfg", "mine"), "My groups", "player"),
      ),
    ],
  };
}

/** The message for one group. */
function postMessage(p: Post) {
  const closed = p.status === "closed";
  const spots = p.size - p.members.length;
  const e = embed()
    .setTitle(`${iconText("lfg")}${p.title}`)
    .setDescription(
      [
        p.note || null,
        `**Players (${p.members.length}/${p.size})** ${p.members.map((m) => `<@${m}>`).join(" ")}`,
        closed ? "**Closed.**" : spots > 0 ? `${spots} spot${spots === 1 ? "" : "s"} left · ends <t:${Math.floor(p.expiresAt.getTime() / 1000)}:R>` : "**Full.**",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  if (closed) return { embeds: [e], components: [] };
  return {
    embeds: [e],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("lfg", "join", p.id), "Join", "check", ButtonStyle.Success).setDisabled(spots <= 0),
        button(cid("lfg", "leave", p.id), "Leave", "cross"),
        button(cid("lfg", "close", p.id), "Close", "cross", ButtonStyle.Danger),
      ),
    ],
  };
}

function createModal() {
  const row = (t: TextInputBuilder) => new ActionRowBuilder<TextInputBuilder>().addComponents(t);
  return new ModalBuilder()
    .setCustomId(cid("lfg", "newm"))
    .setTitle("Looking for group")
    .addComponents(
      row(new TextInputBuilder().setCustomId("title").setLabel("What are you doing?").setStyle(TextInputStyle.Short).setMinLength(3).setMaxLength(80).setPlaceholder("e.g. Raid night on Main, need 3")),
      row(new TextInputBuilder().setCustomId("size").setLabel("Group size, you included").setStyle(TextInputStyle.Short).setMaxLength(2).setPlaceholder("e.g. 4")),
      row(new TextInputBuilder().setCustomId("note").setLabel("Anything else (optional)").setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(300).setPlaceholder("Mic needed, server, time, region...")),
    );
}

async function browseView(guildId: string) {
  const posts = await openLfgPosts(guildId, 10);
  if (!posts.length) return { embeds: [embed().setTitle("Open groups").setDescription("No open groups right now. Press Create to start one.")], components: [] };
  const link = (p: Post) => (p.channelId && p.messageId ? ` · [open](https://discord.com/channels/${guildId}/${p.channelId}/${p.messageId})` : "");
  return {
    embeds: [embed().setTitle("Open groups").setDescription(posts.map((p) => `**${p.title}** · ${p.members.length}/${p.size} · by <@${p.ownerId}>${link(p)}`).join("\n"))],
    components: posts
      .filter((p) => p.status === "open")
      .slice(0, 5)
      .map((p) => new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("lfg", "join", p.id), `Join: ${p.title}`.slice(0, 80), "check", ButtonStyle.Success))),
  };
}

async function mineView(guildId: string, userId: string) {
  const posts = await myLfgPosts(guildId, userId);
  if (!posts.length) return { embeds: [embed().setTitle("My groups").setDescription("You have no open groups.")], components: [] };
  return {
    embeds: [embed().setTitle("My groups").setDescription(posts.map((p) => `**${p.title}** · ${p.members.length}/${p.size}`).join("\n"))],
    components: posts.slice(0, 5).map((p) => new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("lfg", "close", p.id), `Close: ${p.title}`.slice(0, 80), "cross", ButtonStyle.Danger))),
  };
}

/** Updates a group's message after a change. */
async function refreshPostMessage(guild: Guild, p: Post) {
  if (!p.channelId || !p.messageId) return;
  const channel = await guild.channels.fetch(p.channelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  const msg = await channel.messages.fetch(p.messageId).catch(() => null);
  await msg?.edit(postMessage(p)).catch(() => {});
}

async function create(i: ModalSubmitInteraction | ChatInputCommandInteraction, input: { title: string; size: number; note: string }) {
  const guild = i.guild!;
  const settings = await getLfgSettings(guild.id);
  const post = await createLfgPost(guild.id, i.user.id, input);
  const channel = (settings.channelId ? await guild.channels.fetch(settings.channelId).catch(() => null) : null) ?? i.channel;
  if (!channel?.isSendable()) throw new UserError("channel", "I can't post in the LFG channel. Ask an admin to check my permissions.");
  const msg = await channel.send({
    content: settings.pingRoleId ? `<@&${settings.pingRoleId}>` : undefined,
    allowedMentions: { roles: settings.pingRoleId ? [settings.pingRoleId] : [] },
    ...postMessage(post),
  });
  await setLfgMessage(post.id, msg.channelId, msg.id);
  await i.reply({ embeds: [embed().setDescription(`Your group is up: ${msg.url}`)], ...PRIVATE });
}

export async function handleLfgButton(i: ButtonInteraction, parts: string[]) {
  const guildId = i.guildId!;
  const [, action, postId] = parts;
  try {
    if (action === "new") return void (await i.showModal(createModal()));
    if (action === "browse") return void (await i.reply({ ...(await browseView(guildId)), ...PRIVATE }));
    if (action === "mine") return void (await i.reply({ ...(await mineView(guildId, i.user.id)), ...PRIVATE }));
    if (!postId) return;
    let post: Post;
    if (action === "join") post = await joinLfgPost(guildId, postId, i.user.id);
    else if (action === "leave") post = await leaveLfgPost(guildId, postId, i.user.id);
    else if (action === "close") post = await closeLfgPost(guildId, postId, i.user.id, await isStaff(guildId, i.member, i.memberPermissions));
    else return;
    await refreshPostMessage(i.guild!, post);
    const done = action === "join" ? `You joined **${post.title}**. Say hi in the channel.` : action === "leave" ? `You left **${post.title}**.` : `**${post.title}** is closed.`;
    if (action === "join" && post.ownerId !== i.user.id) {
      const owner = await i.client.users.fetch(post.ownerId).catch(() => null);
      await owner?.send({ embeds: [embed().setDescription(`<@${i.user.id}> joined your group **${post.title}** (${post.members.length}/${post.size}).`)] }).catch(() => {});
    }
    await i.reply({ embeds: [embed().setDescription(done)], ...PRIVATE });
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleLfgModal(i: ModalSubmitInteraction, parts: string[]) {
  if (parts[1] !== "newm") return;
  try {
    const size = Number(i.fields.getTextInputValue("size").trim());
    await create(i, { title: i.fields.getTextInputValue("title"), size: Number.isFinite(size) ? size : 0, note: i.fields.getTextInputValue("note") });
  } catch (err) {
    await replyError(i, err);
  }
}

/** /lfg create | browse | close */
export async function lfgCommand(i: ChatInputCommandInteraction) {
  const sub = i.options.getSubcommand();
  if (sub === "create") {
    const title = i.options.getString("what");
    const size = i.options.getInteger("size");
    if (!title || !size) return void (await i.showModal(createModal()));
    return create(i, { title, size, note: i.options.getString("note") ?? "" });
  }
  if (sub === "browse") return void (await i.reply({ ...(await browseView(i.guildId!)), ...PRIVATE }));
  if (sub === "close") return void (await i.reply({ ...(await mineView(i.guildId!, i.user.id)), ...PRIVATE }));
  return void (await i.reply({ ...buildLfgPanel(), ...PRIVATE }));
}

/** Closes expired groups every minute and updates their messages. */
export function startLfgExpiry(client: Client<true>) {
  setInterval(async () => {
    try {
      for (const p of await expireLfgPosts()) {
        const guild = client.guilds.cache.get(p.guildId);
        if (guild) await refreshPostMessage(guild, p);
      }
    } catch (err) {
      console.error("lfg expiry:", err);
    }
  }, 60_000);
}
