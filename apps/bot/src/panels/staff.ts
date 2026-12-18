import { randomBytes } from "node:crypto";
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
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
  type RepliableInteraction,
  type StringSelectMenuInteraction,
  type UserSelectMenuInteraction,
} from "discord.js";
import {
  ITEM_CATEGORIES,
  MODERATION_ACTIONS,
  UserError,
  adminAdjust,
  giveItemCommand,
  isModerationAction,
  itemsForGuild,
  moderationCommand,
  prisma,
  refundPurchase,
  releasePrisoner,
  sendToPrison,
  lengthCheck,
  sayCommand,
  searchItems,
  type GameItem,
  type ModerationAction,
} from "@kobabot/core";
import { icon, iconText, type IconName } from "../icons";
import { sendCommand } from "../rcon/manager";
import { PRIVATE, audit, button, cid, embed, formatAmount, isStaff, replyError } from "../ui";

/**
 * The Staff panel. Every action is a few taps: pick the player from a dropdown, pick what to
 * give, confirm. Only staff (Manage Server, Administrator or a staff role) can use it.
 */
export function buildStaffPanel() {
  const line = (name: IconName, title: string, text: string) => `${iconText(name)}**${title}** ${text}`;
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("staff")}Staff panel`)
        .setDescription(
          [
            "Staff only. Replies are private and every action is logged.",
            "",
            line("give", "Give / Take money", "add or remove currency"),
            line("item", "Give item", "send items in-game, no shortnames"),
            line("refund", "Refund", "refund a purchase"),
            line("kick", "Kick / Ban / Mute", "moderate by gamertag"),
            line("say", "Say", "message everyone in-game"),
            line("clock", "Clock in / out", "start and end your shift (staff added in the dashboard)"),
            line("warning", "Strike", "warning, strike, then ban (3-strike rule)"),
            line("ban", "Prison / Release", "lock a player in the prison for a while (prison spot set in the dashboard)"),
          ].join("\n"),
        ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("st", "give"), "Give money", "give", ButtonStyle.Danger),
        button(cid("st", "take"), "Take money", "take"),
        button(cid("st", "item"), "Give item", "item", ButtonStyle.Danger),
        button(cid("st", "refund"), "Refund", "refund"),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("st", "kick"), "Kick", "kick"),
        button(cid("st", "ban"), "Ban", "ban"),
        button(cid("st", "mute"), "Mute voice", "mute"),
        button(cid("st", "say"), "Say in-game", "say"),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("sh", "in"), "Clock in", "clock", ButtonStyle.Success),
        button(cid("sh", "out"), "Clock out", "clock"),
        button(cid("sh", "me"), "My shift", "staff"),
        button(cid("sh", "strike"), "Strike", "warning", ButtonStyle.Danger),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("st", "prison"), "Prison", "ban", ButtonStyle.Danger),
        button(cid("st", "release"), "Release", "check"),
      ),
    ],
  };
}

async function requireStaff(i: RepliableInteraction & MessageComponentInteraction | ModalSubmitInteraction | ButtonInteraction) {
  if (!(await isStaff(i.guildId!, i.member, i.memberPermissions))) throw new UserError("not_staff", "Only staff can use this.");
}

/** Actions waiting for a server choice, keyed by a short token (customIds are limited to 100 characters). */
type Pending =
  | { kind: "give"; target: string; gamertag: string; shortname: string; quantity: number; actor: string; guildId: string }
  | { kind: "mod"; action: ModerationAction; gamertag: string; reason: string; actor: string; guildId: string }
  | { kind: "say"; message: string; actor: string; guildId: string }
  | { kind: "prison"; gamertag: string; minutes: number; reason: string; actor: string; guildId: string }
  | { kind: "release"; gamertag: string; actor: string; guildId: string };
const pending = new Map<string, Pending & { expires: number }>();

function remember(p: Pending): string {
  for (const [k, v] of pending) if (v.expires < Date.now()) pending.delete(k);
  const token = randomBytes(6).toString("hex");
  pending.set(token, { ...p, expires: Date.now() + 10 * 60_000 });
  return token;
}

function modal(id: string, title: string, inputs: TextInputBuilder[]) {
  return new ModalBuilder()
    .setCustomId(id)
    .setTitle(title)
    .addComponents(inputs.map((t) => new ActionRowBuilder<TextInputBuilder>().addComponents(t)));
}

function input(id: string, label: string, opts: { required?: boolean; max?: number; long?: boolean; placeholder?: string; value?: string } = {}) {
  const t = new TextInputBuilder()
    .setCustomId(id)
    .setLabel(label)
    .setStyle(opts.long ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(opts.required ?? true)
    .setMaxLength(opts.max ?? 100);
  if (opts.placeholder) t.setPlaceholder(opts.placeholder);
  if (opts.value) t.setValue(opts.value);
  return t;
}

function userPicker(action: string, prompt: string) {
  return {
    embeds: [embed().setDescription(prompt)],
    components: [
      new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
        new UserSelectMenuBuilder().setCustomId(cid("st", "user", action)).setPlaceholder("Pick a player").setMaxValues(1),
      ),
    ],
  };
}

export async function handleStaffButton(i: ButtonInteraction, parts: string[]) {
  const action = parts[1]!;
  try {
    await requireStaff(i);
    if (action === "give" || action === "take") return void (await i.reply({ ...userPicker(action, `Who should ${action === "give" ? "get" : "lose"} currency?`), ...PRIVATE }));
    if (action === "item") return void (await i.reply({ ...userPicker("item", "Who should get the item? They need a linked gamertag."), ...PRIVATE }));
    if (action === "refund") return void (await i.reply({ ...userPicker("refund", "Whose purchase do you want to refund?"), ...PRIVATE }));
    if (isModerationAction(action)) {
      const inputs = [input("gamertag", "Gamertag", { max: 32, placeholder: "Exactly as shown in-game" })];
      if (action === "kick" || action === "ban") inputs.push(input("reason", "Reason (players see this)", { required: false, max: 120 }));
      return void (await i.showModal(modal(cid("st", "modm", action), MODERATION_ACTIONS[action].label, inputs)));
    }
    if (action === "prison")
      return void (await i.showModal(
        modal(cid("st", "jail"), "Send to prison", [
          input("gamertag", "Gamertag", { max: 32, placeholder: "Exactly as shown in-game" }),
          input("minutes", "Minutes (0 = until released)", { max: 5, value: "15" }),
          input("reason", "Reason (players see this)", { required: false, max: 120 }),
        ]),
      ));
    if (action === "release") return void (await i.showModal(modal(cid("st", "free"), "Release from prison", [input("gamertag", "Gamertag", { max: 32 })])));
    if (action === "say") return void (await i.showModal(modal(cid("st", "says"), "Say in-game", [input("message", "Message for everyone on the server", { max: 200, long: true })])));
    if (action === "search") return void (await i.showModal(modal(cid("st", "srch", parts[2]!), "Find an item", [input("q", "Item name", { max: 50, placeholder: "e.g. assault rifle" })])));
    if (action === "more") {
      await i.deferUpdate();
      await i.editReply(await itemPicker(i.guildId!, parts[2]!, parts[3]!, Number(parts[4] ?? 0)));
      return;
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleStaffUserSelect(i: UserSelectMenuInteraction, parts: string[]) {
  const action = parts[2]!;
  const target = i.values[0]!;
  try {
    await requireStaff(i);
    if (i.users.get(target)?.bot) throw new UserError("bot", "Pick a player, not a bot.");
    await i.deferUpdate();
    if (action === "give" || action === "take") {
      const currencies = await prisma.currency.findMany({ where: { guildId: i.guildId!, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
      if (currencies.length === 0) throw new UserError("no_currency", "Create a currency in the dashboard first.");
      await i.editReply({
        embeds: [embed().setDescription(`Which currency for <@${target}>?`)],
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(cid("st", "cur", action, target))
              .setPlaceholder("Pick a currency")
              .addOptions(currencies.slice(0, 25).map((c) => ({ label: c.name, value: c.id, ...(c.emoji ? { emoji: c.emoji } : {}) }))),
          ),
        ],
      });
      return;
    }
    if (action === "item") {
      await linkedGamertag(i.guildId!, target);
      await i.editReply(categoryPicker(target));
      return;
    }
    if (action === "refund") {
      const purchases = await prisma.purchase.findMany({
        where: { guildId: i.guildId!, discordId: target, status: { not: "REFUNDED" } },
        include: { shopItem: true },
        orderBy: { createdAt: "desc" },
        take: 25,
      });
      const currencies = new Map((await prisma.currency.findMany({ where: { guildId: i.guildId! } })).map((c) => [c.id, c]));
      if (purchases.length === 0) throw new UserError("none", `<@${target}> has nothing to refund.`);
      await i.editReply({
        embeds: [embed().setDescription(`Pick a purchase by <@${target}> to refund. The price goes back to their wallet.`)],
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(cid("st", "ref", target))
              .setPlaceholder("Pick a purchase")
              .addOptions(
                purchases.map((p) => ({
                  label: p.shopItem.name.slice(0, 100),
                  value: p.id,
                  description: `${formatAmount(p.price)} ${currencies.get(p.currencyId)?.name ?? ""} · ${p.status.toLowerCase().replace("_", " ")} · ${p.createdAt.toISOString().slice(0, 10)}`.slice(0, 100),
                })),
              ),
          ),
        ],
      });
    }
  } catch (err) {
    await replyError(i, err);
  }
}

function categoryPicker(target: string) {
  return {
    embeds: [embed().setDescription(`What should <@${target}> get? Pick a category or search by name.`)],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("st", "cat", target))
          .setPlaceholder("Pick a category")
          .addOptions(ITEM_CATEGORIES.map((c) => ({ label: c.label, value: c.id, ...(icon(c.id) ? { emoji: icon(c.id) } : {}) }))),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("st", "search", target), "Search by name", "item")),
    ],
  };
}

async function guildItems(guildId: string): Promise<GameItem[]> {
  return itemsForGuild(await prisma.customItem.findMany({ where: { guildId } }));
}

function itemOptions(items: GameItem[]) {
  return items.map((it) => {
    const e = icon(it.category as IconName);
    return { label: it.name.slice(0, 100), value: it.shortname, description: ITEM_CATEGORIES.find((c) => c.id === it.category)?.label, ...(e ? { emoji: e } : {}) };
  });
}

async function itemPicker(guildId: string, target: string, category: string, offset: number) {
  const all = (await guildItems(guildId)).filter((it) => it.category === category).sort((a, b) => a.name.localeCompare(b.name));
  const page = all.slice(offset, offset + 25);
  if (page.length === 0) throw new UserError("empty", "No items in that category.");
  const rows: ActionRowBuilder<StringSelectMenuBuilder | ButtonBuilder>[] = [
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder().setCustomId(cid("st", "it", target)).setPlaceholder("Pick an item").addOptions(itemOptions(page)),
    ),
  ];
  const nav: ButtonBuilder[] = [];
  if (offset > 0) nav.push(button(cid("st", "more", target, category, String(Math.max(0, offset - 25))), "Back"));
  if (offset + 25 < all.length) nav.push(button(cid("st", "more", target, category, String(offset + 25)), `More (${all.length - offset - 25})`));
  nav.push(button(cid("st", "search", target), "Search by name", "item"));
  rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(nav));
  const label = ITEM_CATEGORIES.find((c) => c.id === category)?.label ?? category;
  return { embeds: [embed().setDescription(`${label}: ${offset + 1} to ${offset + page.length} of ${all.length}. Pick one for <@${target}>.`)], components: rows };
}

export async function handleStaffSelect(i: StringSelectMenuInteraction, parts: string[]) {
  const step = parts[1];
  try {
    await requireStaff(i);
    if (step === "cur") {
      const [, , action, target] = parts;
      const currency = await prisma.currency.findFirst({ where: { id: i.values[0]!, guildId: i.guildId! } });
      if (!currency) throw new UserError("no_currency", "That currency no longer exists.");
      await i.showModal(
        modal(cid("st", "amt", action!, target!, currency.id), `${action === "give" ? "Give" : "Take"} ${currency.name}`.slice(0, 45), [
          input("amount", "Amount", { max: 9, placeholder: "e.g. 500" }),
          input("note", "Note for the log", { required: false, max: 100 }),
        ]),
      );
      return;
    }
    if (step === "cat") {
      await i.deferUpdate();
      await i.editReply(await itemPicker(i.guildId!, parts[2]!, i.values[0]!, 0));
      return;
    }
    if (step === "it") {
      const items = await guildItems(i.guildId!);
      const item = items.find((it) => it.shortname === i.values[0]);
      if (!item) throw new UserError("no_item", "That item isn't available.");
      await i.showModal(modal(cid("st", "qty", parts[2]!, item.shortname), `Give ${item.name}`.slice(0, 45), [input("qty", "How many?", { max: 6, value: "1" })]));
      return;
    }
    if (step === "ref") {
      await i.deferUpdate();
      const p = await prisma.purchase.findFirst({ where: { id: i.values[0]!, guildId: i.guildId! }, include: { shopItem: true } });
      if (!p) throw new UserError("no_purchase", "That purchase wasn't found.");
      await refundPurchase(p.id, i.user.id);
      await i.editReply({ embeds: [embed().setTitle(`${iconText("check")}Refunded`).setDescription(`**${p.shopItem.name}** for <@${p.discordId}>. The price is back in their wallet.`)], components: [] });
      return;
    }
    if (step === "srv") {
      await i.deferUpdate();
      const job = pending.get(parts[2]!);
      if (!job || job.guildId !== i.guildId) throw new UserError("expired", "That action expired. Start again from the panel.");
      pending.delete(parts[2]!);
      await execute(i, job, i.values[0]!);
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleStaffModal(i: ModalSubmitInteraction, parts: string[]) {
  const step = parts[1];
  try {
    await requireStaff(i);
    if (step === "amt") {
      const [, , action, target, currencyId] = parts;
      const amount = Number(i.fields.getTextInputValue("amount").replace(/[,\s]/g, ""));
      if (!Number.isInteger(amount) || amount <= 0) throw new UserError("bad_amount", "Enter a whole number above 0.");
      const currency = await prisma.currency.findFirst({ where: { id: currencyId!, guildId: i.guildId! } });
      if (!currency) throw new UserError("no_currency", "That currency no longer exists.");
      const note = i.fields.getTextInputValue("note").trim() || undefined;
      await deferUpdateOrReply(i);
      const w = await adminAdjust(currency.id, target!, action === "take" ? -amount : amount, i.user.id, note);
      await i.editReply({
        embeds: [embed().setTitle(`${iconText("check")}Done`).setDescription(`${action === "take" ? "Took" : "Gave"} ${currency.emoji} **${formatAmount(amount)} ${currency.name}** ${action === "take" ? "from" : "to"} <@${target}>. They now have ${formatAmount(w.balance)}.`)],
        components: [],
      });
      return;
    }
    if (step === "srch") {
      const target = parts[2]!;
      const q = i.fields.getTextInputValue("q");
      const results = searchItems(q, { items: await guildItems(i.guildId!), limit: 25 });
      await deferUpdateOrReply(i);
      if (results.length === 0) throw new UserError("no_match", `No items match "${q}".`);
      await i.editReply({
        embeds: [embed().setDescription(`Items matching "${q}". Pick one for <@${target}>.`)],
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder().setCustomId(cid("st", "it", target)).setPlaceholder("Pick an item").addOptions(itemOptions(results)),
          ),
          new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("st", "search", target), "Search again", "item")),
        ],
      });
      return;
    }
    if (step === "qty") {
      const [, , target, shortname] = parts;
      const quantity = Number(i.fields.getTextInputValue("qty").replace(/[,\s]/g, ""));
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) throw new UserError("bad_qty", "Enter a whole number from 1 to 100,000.");
      await deferUpdateOrReply(i);
      const gamertag = await linkedGamertag(i.guildId!, target!);
      await chooseServer(i, { kind: "give", target: target!, gamertag, shortname: shortname!, quantity, actor: i.user.id, guildId: i.guildId! });
      return;
    }
    if (step === "modm") {
      const action = parts[2]!;
      if (!isModerationAction(action)) return;
      const gamertag = i.fields.getTextInputValue("gamertag").trim();
      const reason = i.fields.fields.has("reason") ? i.fields.getTextInputValue("reason").trim() : "";
      if (gamertag.length < 2) throw new UserError("bad_gamertag", "Enter the player's gamertag.");
      await i.deferReply(PRIVATE);
      await chooseServer(i, { kind: "mod", action, gamertag, reason, actor: i.user.id, guildId: i.guildId! });
      return;
    }
    if (step === "jail") {
      const gamertag = i.fields.getTextInputValue("gamertag").trim();
      const minutes = Number(i.fields.getTextInputValue("minutes").trim() || 0);
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > 10080) throw new UserError("bad_minutes", "Minutes must be a whole number from 0 to 10080 (a week).");
      const reason = i.fields.getTextInputValue("reason").trim();
      await i.deferReply(PRIVATE);
      await chooseServer(i, { kind: "prison", gamertag, minutes, reason, actor: i.user.id, guildId: i.guildId! });
      return;
    }
    if (step === "free") {
      await i.deferReply(PRIVATE);
      await chooseServer(i, { kind: "release", gamertag: i.fields.getTextInputValue("gamertag").trim(), actor: i.user.id, guildId: i.guildId! });
      return;
    }
    if (step === "says") {
      const message = i.fields.getTextInputValue("message").trim();
      await i.deferReply(PRIVATE);
      await chooseServer(i, { kind: "say", message, actor: i.user.id, guildId: i.guildId! });
    }
  } catch (err) {
    await replyError(i, err);
  }
}

/** Modals opened from a private message update that message; others get a new private reply. */
async function deferUpdateOrReply(i: ModalSubmitInteraction) {
  if (i.isFromMessage()) await i.deferUpdate();
  else await i.deferReply(PRIVATE);
}

async function linkedGamertag(guildId: string, discordId: string): Promise<string> {
  const link = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId } } });
  if (!link) throw new UserError("not_linked", `<@${discordId}> hasn't linked a gamertag yet. They can use Link on the player panel.`);
  return link.gamertag;
}

async function chooseServer(i: ModalSubmitInteraction | StringSelectMenuInteraction, job: Pending) {
  const servers = await prisma.gameServer.findMany({ where: { guildId: job.guildId, enabled: true }, orderBy: { name: "asc" } });
  if (servers.length === 0) throw new UserError("no_server", "No game server is connected. Add one in the dashboard.");
  if (servers.length === 1) return execute(i, job, servers[0]!.id);
  const token = remember(job);
  await i.editReply({
    embeds: [embed().setDescription("Which server?")],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("st", "srv", token))
          .setPlaceholder("Pick a server")
          .addOptions(servers.slice(0, 25).map((s) => ({ label: s.name, value: s.id, ...(icon("server") ? { emoji: icon("server") } : {}) }))),
      ),
    ],
  });
}

async function execute(i: ModalSubmitInteraction | StringSelectMenuInteraction, job: Pending, serverId: string) {
  const server = await prisma.gameServer.findFirst({ where: { id: serverId, guildId: job.guildId } });
  if (!server) throw new UserError("no_server", "That server no longer exists.");
  if (job.kind === "prison" || job.kind === "release") {
    if (job.kind === "prison") await sendToPrison({ serverId: server.id, gamertag: job.gamertag, minutes: job.minutes, reason: job.reason, byId: job.actor });
    else await releasePrisoner(server.id, job.gamertag, job.actor);
    await audit(job.guildId, job.actor, `staff.${job.kind}`, job.gamertag, { server: server.name, ...(job.kind === "prison" ? { minutes: job.minutes, reason: job.reason } : {}) });
    const summary =
      job.kind === "prison"
        ? `**${job.gamertag}** goes to prison on ${server.name} ${job.minutes ? `for ${job.minutes} min` : "until released"}. If they're offline, it starts when they join.`
        : `**${job.gamertag}** is released on ${server.name}.`;
    await i.editReply({ embeds: [embed().setTitle(`${iconText("check")}Done`).setDescription(summary)], components: [] });
    return;
  }
  let command: string;
  let summary: string;
  if (job.kind === "give") {
    const name = (await guildItems(job.guildId)).find((it) => it.shortname === job.shortname)?.name ?? job.shortname;
    command = giveItemCommand(job.gamertag, job.shortname, job.quantity);
    summary = `Gave **${formatAmount(job.quantity)}× ${name}** to <@${job.target}> (${job.gamertag}) on ${server.name}.`;
  } else if (job.kind === "mod") {
    command = moderationCommand(job.action, job.gamertag, job.reason);
    summary = `${MODERATION_ACTIONS[job.action].label}: **${job.gamertag}** on ${server.name}.`;
  } else {
    const len = lengthCheck(job.message);
    if (len.over) throw new UserError("too_long", len.hint ?? "That message is too long for the game.");
    command = sayCommand(job.message);
    summary = `Sent to everyone on ${server.name}.`;
  }
  try {
    await sendCommand(server.id, command);
  } catch (e) {
    await audit(job.guildId, job.actor, `staff.${job.kind}.failed`, null, { server: server.name, error: String(e) });
    throw new UserError("rcon", `${server.name} didn't respond. Check the server is online and the RCON details are right.`);
  }
  await audit(job.guildId, job.actor, `staff.${job.kind === "mod" ? job.action : job.kind}`, "gamertag" in job ? job.gamertag : null, { server: server.name, command });
  await i.editReply({ embeds: [embed().setTitle(`${iconText("check")}Done`).setDescription(summary)], components: [] });
}
