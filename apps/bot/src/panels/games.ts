import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  type ButtonBuilder,
  type ButtonInteraction,
  type Client,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type UserSelectMenuInteraction,
} from "discord.js";
import {
  DUEL_MINUTES,
  GAMES,
  UserError,
  acceptDuel,
  createDuel,
  declineDuel,
  expireDuels,
  gameCurrencies,
  getGameRules,
  getGameAsset,
  playCoinflip,
  setDuelMessage,
  type CoinSide,
  type Currency,
  type GameId,
} from "@kobabot/core";
import { iconText, type IconName } from "../icons";
import { CASINO_STEPS, handleCasinoButton, handleCasinoModal, handleCasinoSelect } from "./casino";
import { ARCADE_GAMES, ARCADE_NAMES, arcadeMenu } from "./arcade";
import { PRIVATE, button, cid, embed, formatAmount, replyError } from "../ui";

/**
 * Games, all under /play and the Games panel. Virtual currency only.
 * customIds: kb:g:<step>:<args>.
 */
const COIN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../assets/games");
/** The coin face: the server owner's own art if they uploaded it, else KOBA's. Duels use the same coin. */
async function coinFile(guildId: string, side: CoinSide) {
  const own = await getGameAsset(guildId, "coinflip", side);
  return new AttachmentBuilder(own ?? path.join(COIN_DIR, `coin-${side}.png`), { name: `coin-${side}.png` });
}
const sideLabel = (s: CoinSide) => (s === "heads" ? "Heads" : "Tails");
const amount = (c: Pick<Currency, "emoji" | "name">, n: number) => `${c.emoji ? c.emoji + " " : ""}**${formatAmount(n)} ${c.name}**`;

const GAME_ICON: Partial<Record<GameId, IconName>> = { coinflip: "heads", duel: "duel", dice: "dice", slots: "slots", blackjack: "cards", wheel: "wheel", roulette: "roulette", plinko: "plinko" };

export function buildGamesPanel() {
  const ready = GAMES.filter((g) => g.ready && !(ARCADE_GAMES as readonly string[]).includes(g.id));
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("games")}Games`)
        .setDescription(
          [
            "Play with your server currency. Only you see your solo games.",
            "",
            ...ready.map((g) => `${iconText(GAME_ICON[g.id] ?? "games")}**${g.name}** ${g.blurb}`),
            "",
            `**More games** in the list below: ${ARCADE_GAMES.map((g) => ARCADE_NAMES[g]).join(", ")}.`,
            "Jackpot, raffle, heist and trivia are posted in the channel for everyone to join.",
          ].join("\n"),
        ),
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("g", "cf"), "Coin flip", "heads", ButtonStyle.Danger),
        button(cid("g", "go", "dice"), "Dice", "dice", ButtonStyle.Danger),
        button(cid("g", "go", "slots"), "Slots", "slots", ButtonStyle.Danger),
        button(cid("g", "go", "blackjack"), "Blackjack", "cards", ButtonStyle.Danger),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("g", "go", "wheel"), "Wheel", "wheel", ButtonStyle.Danger),
        button(cid("g", "go", "roulette"), "Roulette", "roulette", ButtonStyle.Danger),
        button(cid("g", "go", "plinko"), "Peg Drop", "plinko", ButtonStyle.Danger),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("g", "du"), "Duel a player", "duel", ButtonStyle.Danger)),
      arcadeMenu(),
    ],
  };
}

function betModal(id: string, title: string, min: number, max: number) {
  return new ModalBuilder()
    .setCustomId(id)
    .setTitle(title.slice(0, 45))
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("bet")
          .setLabel(`Bet (${formatAmount(min)} to ${formatAmount(max)})`.slice(0, 45))
          .setStyle(TextInputStyle.Short)
          .setMaxLength(12)
          .setRequired(true),
      ),
    );
}

function parseBet(i: ModalSubmitInteraction): number {
  const n = Number(i.fields.getTextInputValue("bet").replace(/[,\s]/g, ""));
  if (!Number.isInteger(n) || n <= 0) throw new UserError("bad_bet", "Enter a whole number above 0.");
  return n;
}

function currencyPicker(id: string, currencies: Currency[], prompt: string) {
  return {
    embeds: [embed().setDescription(prompt)],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(id)
          .setPlaceholder("Pick a currency")
          .addOptions(currencies.slice(0, 25).map((c) => ({ label: c.name, value: c.id, ...(c.emoji ? { emoji: c.emoji } : {}) }))),
      ),
    ],
  };
}

async function playableCurrencies(guildId: string, game: GameId) {
  const rules = await getGameRules(guildId, game);
  if (!rules.enabled) throw new UserError("game_off", "This game is switched off here.");
  const currencies = await gameCurrencies(guildId, rules);
  if (currencies.length === 0) throw new UserError("no_currency", "No currency can be used for this game yet. Ask an admin.");
  return { rules, currencies };
}

// ---------- coin flip ----------

function pickSide(currency: Currency, bet: number) {
  return {
    embeds: [embed().setTitle("Coin flip").setDescription(`Bet: ${amount(currency, bet)}\n\nCall it.`)],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("g", "cfp", currency.id, String(bet), "heads"), "Heads", "heads", ButtonStyle.Danger),
        button(cid("g", "cfp", currency.id, String(bet), "tails"), "Tails", "tails", ButtonStyle.Danger),
      ),
    ],
    files: [],
  };
}

async function flip(i: ButtonInteraction, currencyId: string, bet: number, pick: CoinSide) {
  const r = await playCoinflip({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, pick, channelId: i.channelId });
  const e = embed()
    .setTitle(r.won ? `${sideLabel(r.result)}. You win!` : `${sideLabel(r.result)}. You lose.`)
    .setThumbnail(`attachment://coin-${r.result}.png`)
    .setDescription(
      `You called **${sideLabel(pick)}**.\n${r.won ? `You won ${amount(r.currency, r.payout - bet)}.` : `You lost ${amount(r.currency, bet)}.`}\nBalance: ${amount(r.currency, r.balance)}`,
    );
  return {
    embeds: [e],
    files: [await coinFile(i.guildId!, r.result)],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("g", "cfp", currencyId, String(bet), "heads"), "Again: Heads", "heads"),
        button(cid("g", "cfp", currencyId, String(bet), "tails"), "Again: Tails", "tails"),
        button(cid("g", "cfb", currencyId), "Change bet", "balance"),
      ),
    ],
  };
}

// ---------- duels ----------

type DuelSource = Pick<ModalSubmitInteraction, "channel" | "guildId" | "channelId" | "user">;

async function postDuel(i: DuelSource, opponentId: string, currencyId: string, bet: number) {
  if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
  const duel = await createDuel({ guildId: i.guildId!, channelId: i.channelId!, challengerId: i.user.id, opponentId, currencyId, bet });
  const expires = Math.floor(duel.expiresAt.getTime() / 1000);
  const msg = await i.channel.send({
    content: `<@${opponentId}>`,
    embeds: [
      embed()
        .setTitle(`${iconText("duel")}Duel`)
        .setThumbnail("attachment://coin-heads.png")
        .setDescription(
          `<@${i.user.id}> challenges <@${opponentId}> to a coin flip for ${amount(duel.currency, bet)} each.\n` +
            `Winner takes the pot. Expires <t:${expires}:R>; the bet is returned if nobody accepts.`,
        ),
    ],
    files: [await coinFile(i.guildId!, "heads")],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("g", "da", duel.id), "Accept", "check", ButtonStyle.Danger),
        button(cid("g", "dd", duel.id), "Decline", "cross"),
      ),
    ],
    allowedMentions: { users: [opponentId] },
  });
  await setDuelMessage(duel.id, msg.id);
  return duel;
}

// ---------- handlers ----------

export async function handleGamesButton(i: ButtonInteraction, parts: string[]) {
  const step = parts[1];
  if (step && CASINO_STEPS.has(step)) return handleCasinoButton(i, parts);
  try {
    if (step === "cf" || step === "cfb") {
      const { rules, currencies } = await playableCurrencies(i.guildId!, "coinflip");
      const chosen = currencies.find((c) => c.id === parts[2]) ?? (currencies.length === 1 ? currencies[0] : undefined);
      if (chosen) return void (await i.showModal(betModal(cid("g", "cfm", chosen.id), `Coin flip: ${chosen.name}`, rules.minBet, rules.maxBet)));
      return void (await i.reply({ ...currencyPicker(cid("g", "cfc"), currencies, "What do you want to bet?"), ...PRIVATE }));
    }
    if (step === "cfp") {
      const [, , currencyId, bet, side] = parts;
      await i.deferUpdate();
      const result = await flip(i, currencyId!, Number(bet), side === "tails" ? "tails" : "heads");
      await i.editReply(result);
      return;
    }
    if (step === "du") {
      await playableCurrencies(i.guildId!, "duel");
      await i.reply({
        embeds: [embed().setDescription(`Who do you want to duel? They get ${DUEL_MINUTES} minutes to accept.`)],
        components: [
          new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
            new UserSelectMenuBuilder().setCustomId(cid("g", "duu")).setPlaceholder("Pick a player").setMaxValues(1),
          ),
        ],
        ...PRIVATE,
      });
      return;
    }
    if (step === "da") {
      await i.deferUpdate();
      const r = await acceptDuel(parts[2]!, i.user.id);
      const loserSide: CoinSide = Math.random() < 0.5 ? "heads" : "tails";
      const winSide: CoinSide = loserSide === "heads" ? "tails" : "heads";
      await i.editReply({
        content: "",
        embeds: [
          embed()
            .setTitle(`${iconText("duel")}Duel over`)
            .setThumbnail(`attachment://coin-${winSide}.png`)
            .setDescription(`The coin landed **${sideLabel(winSide)}**.\n<@${r.winnerId}> beats <@${r.loserId}> and wins ${amount(r.currency, r.payout)}.`),
        ],
        files: [await coinFile(i.guildId!, winSide)],
        attachments: [],
        components: [],
        allowedMentions: { parse: [] },
      });
      return;
    }
    if (step === "dd") {
      await i.deferUpdate();
      const d = await declineDuel(parts[2]!, i.user.id);
      await i.editReply({
        content: "",
        embeds: [embed().setTitle("Duel called off").setDescription(`${i.user.id === d.challengerId ? `<@${d.challengerId}> cancelled` : `<@${d.opponentId}> declined`}. ${amount(d.currency, d.bet)} went back to <@${d.challengerId}>.`)],
        files: [],
        attachments: [],
        components: [],
        allowedMentions: { parse: [] },
      });
    }
  } catch (err) {
    // Errors on the public duel message must stay private to the person who pressed.
    if (step === "da" || step === "dd") await i.followUp({ embeds: [embed().setTitle("Can't do that").setDescription(err instanceof UserError ? err.message : "Something went wrong.")], ...PRIVATE }).catch(() => {});
    else await replyError(i, err);
    if (!(err instanceof UserError)) console.error(err);
  }
}

export async function handleGamesSelect(i: StringSelectMenuInteraction, parts: string[]) {
  if (parts[1] === "cur") return handleCasinoSelect(i, parts);
  try {
    const rules = await getGameRules(i.guildId!, parts[1] === "duc" ? "duel" : "coinflip");
    const currency = (await gameCurrencies(i.guildId!, rules)).find((c) => c.id === i.values[0]);
    if (!currency) throw new UserError("no_currency", "That currency can't be used here.");
    if (parts[1] === "cfc") return void (await i.showModal(betModal(cid("g", "cfm", currency.id), `Coin flip: ${currency.name}`, rules.minBet, rules.maxBet)));
    if (parts[1] === "duc") return void (await i.showModal(betModal(cid("g", "dum", parts[2]!, currency.id), `Duel: ${currency.name}`, rules.minBet, rules.maxBet)));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleGamesUserSelect(i: UserSelectMenuInteraction) {
  try {
    const opponent = i.users.first();
    if (!opponent) return;
    if (opponent.bot) throw new UserError("bot", "Pick a player, not a bot.");
    if (opponent.id === i.user.id) throw new UserError("self", "You can't duel yourself.");
    const { rules, currencies } = await playableCurrencies(i.guildId!, "duel");
    if (currencies.length === 1) return void (await i.showModal(betModal(cid("g", "dum", opponent.id, currencies[0]!.id), `Duel: ${currencies[0]!.name}`, rules.minBet, rules.maxBet)));
    await i.update(currencyPicker(cid("g", "duc", opponent.id), currencies, `What are you betting against <@${opponent.id}>?`));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleGamesModal(i: ModalSubmitInteraction, parts: string[]) {
  if (parts[1] === "bm" || parts[1] === "rn") return handleCasinoModal(i, parts);
  try {
    const bet = parseBet(i);
    if (parts[1] === "cfm") {
      const rules = await getGameRules(i.guildId!, "coinflip");
      const currency = (await gameCurrencies(i.guildId!, rules)).find((c) => c.id === parts[2]);
      if (!currency) throw new UserError("no_currency", "That currency can't be used here.");
      if (bet < rules.minBet || bet > rules.maxBet) throw new UserError("bet_range", `Bet between ${formatAmount(rules.minBet)} and ${formatAmount(rules.maxBet)}.`);
      if (i.isFromMessage() && i.message?.flags.has("Ephemeral")) await i.update({ ...pickSide(currency, bet), attachments: [] });
      else await i.reply({ ...pickSide(currency, bet), ...PRIVATE });
      return;
    }
    if (parts[1] === "dum") {
      await i.deferReply(PRIVATE);
      const duel = await postDuel(i, parts[2]!, parts[3]!, bet);
      await i.editReply({ embeds: [embed().setDescription(`${iconText("check")}Duel posted. ${amount(duel.currency, bet)} is held until it ends.`)] });
    }
  } catch (err) {
    await replyError(i, err);
  }
}

/** Closes duels nobody accepted, returns the bets and updates their messages. Every 30 seconds. */
export function startDuelExpiry(client: Client<true>) {
  setInterval(async () => {
    try {
      for (const d of await expireDuels()) {
        if (!d.messageId) continue;
        const channel = await client.channels.fetch(d.channelId).catch(() => null);
        if (!channel?.isTextBased()) continue;
        const msg = await channel.messages.fetch(d.messageId).catch(() => null);
        await msg
          ?.edit({
            content: "",
            embeds: [embed().setTitle("Duel expired").setDescription(`Nobody accepted in time. ${amount(d.currency, d.bet)} went back to <@${d.challengerId}>.`)],
            files: [],
            attachments: [],
            components: [],
            allowedMentions: { parse: [] },
          })
          .catch(() => {});
      }
    } catch (e) {
      console.error("Duel expiry error", e);
    }
  }, 30_000);
}

/** /play coinflip and /play duel, the slash-command backup to the panel. */
export async function playCoinflipCommand(i: import("discord.js").ChatInputCommandInteraction) {
  const currencyId = i.options.getString("currency", true);
  const bet = i.options.getInteger("bet", true);
  const side = (i.options.getString("side", true) === "tails" ? "tails" : "heads") as CoinSide;
  await i.deferReply(PRIVATE);
  const r = await playCoinflip({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, pick: side, channelId: i.channelId });
  await i.editReply({
    embeds: [
      embed()
        .setTitle(r.won ? `${sideLabel(r.result)}. You win!` : `${sideLabel(r.result)}. You lose.`)
        .setThumbnail(`attachment://coin-${r.result}.png`)
        .setDescription(`${r.won ? `You won ${amount(r.currency, r.payout - bet)}.` : `You lost ${amount(r.currency, bet)}.`}\nBalance: ${amount(r.currency, r.balance)}`),
    ],
    files: [await coinFile(i.guildId!, r.result)],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(cid("g", "cfp", currencyId, String(bet), "heads"), "Again: Heads", "heads"),
        button(cid("g", "cfp", currencyId, String(bet), "tails"), "Again: Tails", "tails"),
      ),
    ],
  });
}

export async function playDuelCommand(i: import("discord.js").ChatInputCommandInteraction) {
  const opponent = i.options.getUser("opponent", true);
  if (opponent.bot) throw new UserError("bot", "Pick a player, not a bot.");
  if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
  await i.deferReply(PRIVATE);
  const duel = await postDuel(i, opponent.id, i.options.getString("currency", true), i.options.getInteger("bet", true));
  await i.editReply({ embeds: [embed().setDescription(`${iconText("check")}Duel posted. ${amount(duel.currency, duel.bet)} is held until it ends.`)] });
}

