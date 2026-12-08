import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import {
  DICE_BETS,
  PLINKO_MULTS,
  SLOT_SYMBOLS,
  WHEEL_SEGMENTS,
  playPlinko,
  playRoulette,
  playWheel,
  rouletteBet,
  UserError,
  blackjackMove,
  expireHands,
  gameCurrencies,
  getGameAsset,
  getGameRules,
  getOpenHand,
  handForDisplay,
  playDice,
  playSlots,
  prisma,
  startBlackjack,
  type BlackjackHand,
  type BlackjackMove,
  type Currency,
  type DicePick,
} from "@kobabot/core";
import { pngData, renderBlackjack, renderPlinko, renderRoulette, renderSlots, renderWheel } from "../render";
import { PRIVATE, button, cid, embed, formatAmount, replyError } from "../ui";

/**
 * Dice, slots and blackjack. customIds:
 *   kb:g:go:<game>[:<currency>]        open a game (picks currency, then asks for the bet)
 *   kb:g:cur:<game>                    currency select
 *   kb:g:bm:<game>:<currency>          bet modal
 *   kb:g:dp:<currency>:<bet>:<pick>    roll dice
 *   kb:g:sp:<currency>:<bet>           spin slots
 *   kb:g:bjn:<currency>:<bet>          new blackjack hand
 *   kb:g:bj:<hand>:<version>:<move>    blackjack move
 *   kb:g:wh:<currency>:<bet>           spin the wheel
 *   kb:g:pl:<currency>:<bet>           drop a plinko ball
 *   kb:g:rl:<currency>:<bet>:<pick>    roulette spin (pick: red, black, odd, even, low, high, d1-d3, n0-n36)
 *   kb:g:rp:<currency>:<bet>           roulette: show the bet picker
 *   kb:g:rn:<currency>:<bet>           roulette: number modal (button and modal)
 */
const CASINO_GAMES = ["dice", "slots", "blackjack", "wheel", "roulette", "plinko"] as const;
export type CasinoGame = (typeof CASINO_GAMES)[number];
const NAMES: Record<CasinoGame, string> = { dice: "Dice", slots: "Slots", blackjack: "Blackjack", wheel: "Wheel", roulette: "Roulette", plinko: "Peg Drop" };
const isCasino = (g: string | undefined): g is CasinoGame => (CASINO_GAMES as readonly string[]).includes(g ?? "");
const amount = (c: Pick<Currency, "emoji" | "name">, n: number) => `${c.emoji ? c.emoji + " " : ""}**${formatAmount(n)} ${c.name}**`;

export const CASINO_STEPS = new Set(["go", "dp", "sp", "bjn", "bj", "wh", "pl", "rl", "rp", "rn"]);

async function playable(guildId: string, game: CasinoGame) {
  const rules = await getGameRules(guildId, game);
  if (!rules.enabled) throw new UserError("game_off", "This game is switched off here.");
  const currencies = await gameCurrencies(guildId, rules);
  if (currencies.length === 0) throw new UserError("no_currency", "No currency can be used for this game yet. Ask an admin.");
  return { rules, currencies };
}

function betModal(game: CasinoGame, currency: Currency, min: number, max: number) {
  return new ModalBuilder()
    .setCustomId(cid("g", "bm", game, currency.id))
    .setTitle(`${NAMES[game]}: ${currency.name}`.slice(0, 45))
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder().setCustomId("bet").setLabel(`Bet (${formatAmount(min)} to ${formatAmount(max)})`.slice(0, 45)).setStyle(TextInputStyle.Short).setMaxLength(12).setRequired(true),
      ),
    );
}

const againRow = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);

// ---------- dice ----------

function dicePicker(currency: Currency, bet: number) {
  return {
    embeds: [
      embed()
        .setTitle("Dice")
        .setDescription(`Bet: ${amount(currency, bet)}\n\nTwo dice are rolled. Under 7 or over 7 pays 2.4x your bet, exactly 7 pays 6x.`),
    ],
    components: [diceRow(currency.id, bet)],
    files: [],
    attachments: [],
  };
}

const diceRow = (currencyId: string, bet: number, again = false) =>
  againRow(
    ...(Object.keys(DICE_BETS) as DicePick[]).map((p) => button(cid("g", "dp", currencyId, String(bet), p), `${again ? "Again: " : ""}${DICE_BETS[p].label}`, "dice", ButtonStyle.Danger)),
  );

async function rollDice(i: { guildId: string | null; user: { id: string }; channelId: string | null }, currencyId: string, bet: number, pick: DicePick) {
  const r = await playDice({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, pick, channelId: i.channelId });
  const { dice, total } = r.outcome;
  const title = r.won ? `${total}. You win!` : `${total}. You lose.`;
  return {
    embeds: [
      embed()
        .setTitle(title)
        .setDescription(
          [
            `The dice show **${dice[0]}** and **${dice[1]}**. You bet on **${DICE_BETS[pick].label}**.`,
            r.won ? `You won ${amount(r.currency, r.payout - bet)}.` : `You lost ${amount(r.currency, bet)}.`,
            `Balance: ${amount(r.currency, r.balance)}`,
          ].join("\n"),
        ),
    ],
    components: [diceRow(currencyId, bet, true), againRow(button(cid("g", "go", "dice", currencyId), "Change bet", "balance"))],
    files: [],
    attachments: [],
  };
}

// ---------- slots ----------

async function spin(i: { guildId: string | null; user: { id: string }; channelId: string | null }, currencyId: string, bet: number) {
  const r = await playSlots({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, channelId: i.channelId });
  const reels = r.outcome.reels;
  const counts = new Map<string, number>();
  for (const s of reels) counts.set(s, (counts.get(s) ?? 0) + 1);
  const winning = reels.map((s) => r.mult > 0 && (counts.get(s) ?? 0) >= 2);
  // The server's own symbol pictures, where the owner uploaded them.
  const own = new Map<string, string>();
  await Promise.all(
    [...new Set(reels)].map(async (shortname) => {
      const n = SLOT_SYMBOLS.findIndex((x) => x.shortname === shortname);
      const png = n >= 0 ? await getGameAsset(i.guildId!, "slots", `symbol-${n}`) : null;
      if (png) own.set(shortname, pngData(png));
    }),
  );
  const png = await renderSlots(reels, winning, own);
  const names = reels.map((s) => SLOT_SYMBOLS.find((x) => x.shortname === s)?.name ?? s);
  const title = r.won ? (r.outcome.kind === "triple" ? "Three of a kind!" : "A pair. You win!") : r.push ? "A pair. Bet back." : "No match.";
  return {
    embeds: [
      embed()
        .setTitle(title)
        .setImage("attachment://slots.png")
        .setDescription(
          [
            names.join("  |  "),
            r.won ? `You won ${amount(r.currency, r.payout - bet)}.` : r.push ? `Your ${amount(r.currency, bet)} came back.` : `You lost ${amount(r.currency, bet)}.`,
            `Balance: ${amount(r.currency, r.balance)}`,
          ].join("\n"),
        ),
    ],
    files: [new AttachmentBuilder(png, { name: "slots.png" })],
    attachments: [],
    components: [againRow(button(cid("g", "sp", currencyId, String(bet)), "Spin again", "slots", ButtonStyle.Danger), button(cid("g", "go", "slots", currencyId), "Change bet", "balance"))],
  };
}

export function slotsPayTable(): string {
  return SLOT_SYMBOLS.map((s) => `**${s.name}**: three pay ${s.triple / 100}x, two pay ${s.pair / 100}x`).join("\n");
}

// ---------- blackjack ----------

const RESULT_TEXT: Record<string, string> = {
  blackjack: "Blackjack! You win 3 to 2.",
  win: "You beat the dealer.",
  dealer_bust: "The dealer went bust. You win.",
  push: "Push. Your bet comes back.",
  loss: "The dealer wins.",
  bust: "Bust. Over 21.",
  dealer_blackjack: "The dealer has blackjack.",
};

async function tableView(hand: BlackjackHand, currency: Currency, balance: number | null) {
  const d = handForDisplay(hand);
  const back = d.dealerHidden ? await getGameAsset(hand.guildId, "blackjack", "card-back") : null;
  const png = renderBlackjack(d, back ? pngData(back) : undefined);
  const playing = hand.status === "PLAYING";
  const lines = [`Bet: ${amount(currency, hand.bet)}`];
  if (!playing) {
    lines.unshift(RESULT_TEXT[hand.result ?? ""] ?? "Hand over.");
    if (hand.payout > hand.bet) lines.push(`You won ${amount(currency, hand.payout - hand.bet)}.`);
    else if (hand.payout === hand.bet) lines.push("Your bet came back.");
    else lines.push(`You lost ${amount(currency, hand.bet)}.`);
    if (balance != null) lines.push(`Balance: ${amount(currency, balance)}`);
  }
  const components = playing
    ? [
        againRow(
          button(cid("g", "bj", hand.id, String(hand.version), "hit"), "Hit", "hit", ButtonStyle.Danger),
          button(cid("g", "bj", hand.id, String(hand.version), "stand"), "Stand", "stand"),
          ...(d.canDouble ? [button(cid("g", "bj", hand.id, String(hand.version), "double"), "Double", "double")] : []),
        ),
      ]
    : [againRow(button(cid("g", "bjn", currency.id, String(hand.doubled ? hand.bet / 2 : hand.bet)), "Deal again", "cards", ButtonStyle.Danger), button(cid("g", "go", "blackjack", currency.id), "Change bet", "balance"))];
  return {
    embeds: [embed().setTitle(playing ? "Blackjack" : "Blackjack: hand over").setDescription(lines.join("\n")).setImage("attachment://table.png")],
    files: [new AttachmentBuilder(png, { name: "table.png" })],
    attachments: [],
    components,
  };
}

async function deal(i: { guildId: string | null; user: { id: string }; channelId: string | null }, currencyId: string, bet: number) {
  try {
    const r = await startBlackjack({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, channelId: i.channelId });
    return tableView(r.hand, r.currency, r.balance);
  } catch (err) {
    // A hand is already going: show it, so the player can finish it.
    if (err instanceof UserError && err.code === "hand_open") {
      const open = await getOpenHand(i.guildId!, i.user.id);
      if (open) return tableView(open, await prisma.currency.findUniqueOrThrow({ where: { id: open.currencyId } }), null);
    }
    throw err;
  }
}

async function move(i: ButtonInteraction, handId: string, version: number, mv: BlackjackMove) {
  try {
    const r = await blackjackMove(handId, i.user.id, mv, version);
    return tableView(r.hand, r.currency, r.balance);
  } catch (err) {
    // An old button: show the hand as it stands now instead of an error.
    if (err instanceof UserError && (err.code === "hand_over" || err.code === "stale")) {
      const hand = await prisma.blackjackHand.findUnique({ where: { id: handId } });
      if (hand && hand.discordId === i.user.id) return tableView(hand, await prisma.currency.findUniqueOrThrow({ where: { id: hand.currencyId } }), null);
    }
    throw err;
  }
}

// ---------- wheel, plinko, roulette ----------

type Player = { guildId: string | null; user: { id: string }; channelId: string | null };

function resultLines(r: { won: boolean; push: boolean; payout: number; balance: number; currency: Currency }, bet: number) {
  const net = r.won ? `You won ${amount(r.currency, r.payout - bet)}.` : r.push ? "Your bet came back." : r.payout > 0 ? `You got back ${amount(r.currency, r.payout)} of your bet.` : `You lost ${amount(r.currency, bet)}.`;
  return [net, `Balance: ${amount(r.currency, r.balance)}`];
}

async function spinWheel(i: Player, currencyId: string, bet: number) {
  const r = await playWheel({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, channelId: i.channelId });
  const mult = WHEEL_SEGMENTS[r.outcome.segment]!.mult / 100;
  return {
    embeds: [embed().setTitle(`The wheel stops on ${mult}x`).setDescription(resultLines(r, bet).join("\n")).setImage("attachment://wheel.png")],
    files: [new AttachmentBuilder(renderWheel(WHEEL_SEGMENTS, r.outcome.segment), { name: "wheel.png" })],
    attachments: [],
    components: [againRow(button(cid("g", "wh", currencyId, String(bet)), "Spin again", "wheel", ButtonStyle.Danger), button(cid("g", "go", "wheel", currencyId), "Change bet", "balance"))],
  };
}

async function dropPlinko(i: Player, currencyId: string, bet: number) {
  const r = await playPlinko({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, channelId: i.channelId });
  const mult = PLINKO_MULTS[r.outcome.bucket]! / 100;
  return {
    embeds: [embed().setTitle(`The ball lands on ${mult}x`).setDescription(resultLines(r, bet).join("\n")).setImage("attachment://plinko.png")],
    files: [new AttachmentBuilder(renderPlinko(r.outcome.path, PLINKO_MULTS, r.outcome.bucket), { name: "plinko.png" })],
    attachments: [],
    components: [againRow(button(cid("g", "pl", currencyId, String(bet)), "Drop again", "plinko", ButtonStyle.Danger), button(cid("g", "go", "plinko", currencyId), "Change bet", "balance"))],
  };
}

function roulettePicker(currency: Currency, bet: number) {
  const b = (pick: string, label: string) => button(cid("g", "rl", currency.id, String(bet), pick), label, undefined, pick === "red" ? ButtonStyle.Danger : ButtonStyle.Secondary);
  return {
    embeds: [
      embed()
        .setTitle("Roulette")
        .setDescription(`Bet: ${amount(currency, bet)}\n\nRed, black, odd, even or a half pay 2x. A dozen pays 3x. One number pays 36x. Zero is green.`),
    ],
    components: [
      againRow(b("red", "Red"), b("black", "Black"), b("odd", "Odd"), b("even", "Even")),
      againRow(b("low", "1 to 18"), b("high", "19 to 36"), b("d1", "1 to 12"), b("d2", "13 to 24"), b("d3", "25 to 36")),
      againRow(button(cid("g", "rn", currency.id, String(bet)), "Pick a number", "roulette")),
    ],
    files: [],
    attachments: [],
  };
}

async function spinRoulette(i: Player, currencyId: string, bet: number, pick: string) {
  const r = await playRoulette({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, pick, channelId: i.channelId });
  const { number, color, label } = r.outcome;
  const colorName = color === "green" ? "green" : color;
  return {
    embeds: [
      embed()
        .setTitle(`${number} ${colorName}. ${r.won ? "You win!" : "You lose."}`)
        .setThumbnail("attachment://ball.png")
        .setDescription([`You bet on **${label}**.`, ...resultLines(r, bet)].join("\n")),
    ],
    files: [new AttachmentBuilder(renderRoulette(number, color), { name: "ball.png" })],
    attachments: [],
    components: [
      againRow(
        button(cid("g", "rl", currencyId, String(bet), pick), `Again: ${label}`, "roulette", ButtonStyle.Danger),
        button(cid("g", "rp", currencyId, String(bet)), "Change pick", "roulette"),
        button(cid("g", "go", "roulette", currencyId), "Change bet", "balance"),
      ),
    ],
  };
}

function numberModal(currencyId: string, bet: number) {
  return new ModalBuilder()
    .setCustomId(cid("g", "rn", currencyId, String(bet)))
    .setTitle("Roulette: pick a number")
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("num").setLabel("Number from 0 to 36").setStyle(TextInputStyle.Short).setMaxLength(2).setRequired(true)));
}

// ---------- handlers ----------

export async function handleCasinoButton(i: ButtonInteraction, parts: string[]) {
  const step = parts[1];
  try {
    if (step === "go") {
      const game = parts[2];
      if (!isCasino(game)) return;
      const { rules, currencies } = await playable(i.guildId!, game);
      const chosen = currencies.find((c) => c.id === parts[3]) ?? (currencies.length === 1 ? currencies[0] : undefined);
      if (chosen) return void (await i.showModal(betModal(game, chosen, rules.minBet, rules.maxBet)));
      const picker = {
        embeds: [embed().setDescription(game === "slots" ? `What do you want to bet?\n\n${slotsPayTable()}` : "What do you want to bet?")],
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(cid("g", "cur", game))
              .setPlaceholder("Pick a currency")
              .addOptions(currencies.slice(0, 25).map((c) => ({ label: c.name, value: c.id, ...(c.emoji ? { emoji: c.emoji } : {}) }))),
          ),
        ],
      };
      return void (await i.reply({ ...picker, ...PRIVATE }));
    }
    if (step === "rn") return void (await i.showModal(numberModal(parts[2]!, Number(parts[3]))));
    await i.deferUpdate();
    if (step === "wh") await i.editReply(await spinWheel(i, parts[2]!, Number(parts[3])));
    else if (step === "pl") await i.editReply(await dropPlinko(i, parts[2]!, Number(parts[3])));
    else if (step === "rl") await i.editReply(await spinRoulette(i, parts[2]!, Number(parts[3]), parts[4]!));
    else if (step === "rp") {
      const currency = await prisma.currency.findFirst({ where: { id: parts[2]!, guildId: i.guildId! } });
      if (currency) await i.editReply(roulettePicker(currency, Number(parts[3])));
    } else if (step === "dp") {
      const [, , currencyId, bet, pick] = parts;
      if (!(pick! in DICE_BETS)) return;
      await i.editReply(await rollDice(i, currencyId!, Number(bet), pick as DicePick));
    } else if (step === "sp") {
      await i.editReply(await spin(i, parts[2]!, Number(parts[3])));
    } else if (step === "bjn") {
      await i.editReply(await deal(i, parts[2]!, Number(parts[3])));
    } else if (step === "bj") {
      const mv = parts[4] as BlackjackMove;
      if (!["hit", "stand", "double"].includes(mv)) return;
      await i.editReply(await move(i, parts[2]!, Number(parts[3]), mv));
    }
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleCasinoSelect(i: StringSelectMenuInteraction, parts: string[]) {
  try {
    const game = parts[2];
    if (!isCasino(game)) return;
    const { rules, currencies } = await playable(i.guildId!, game);
    const currency = currencies.find((c) => c.id === i.values[0]);
    if (!currency) throw new UserError("no_currency", "That currency can't be used here.");
    await i.showModal(betModal(game, currency, rules.minBet, rules.maxBet));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleCasinoModal(i: ModalSubmitInteraction, parts: string[]) {
  if (parts[1] === "rn") {
    try {
      const raw = i.fields.getTextInputValue("num").trim();
      if (!/^\d{1,2}$/.test(raw) || Number(raw) > 36) throw new UserError("bad_pick", "Enter a number from 0 to 36.");
      rouletteBet(`n${Number(raw)}`);
      await i.deferUpdate();
      await i.editReply(await spinRoulette(i, parts[2]!, Number(parts[3]), `n${Number(raw)}`));
    } catch (err) {
      await replyError(i, err);
    }
    return;
  }
  try {
    const game = parts[2];
    if (!isCasino(game)) return;
    const bet = Number(i.fields.getTextInputValue("bet").replace(/[,\s]/g, ""));
    if (!Number.isInteger(bet) || bet <= 0) throw new UserError("bad_bet", "Enter a whole number above 0.");
    const { rules, currencies } = await playable(i.guildId!, game);
    const currency = currencies.find((c) => c.id === parts[3]);
    if (!currency) throw new UserError("no_currency", "That currency can't be used here.");
    if (bet < rules.minBet || bet > rules.maxBet) throw new UserError("bet_range", `Bet between ${formatAmount(rules.minBet)} and ${formatAmount(rules.maxBet)}.`);
    const fromPrivate = i.isFromMessage() && i.message?.flags.has("Ephemeral");
    if (fromPrivate) await i.deferUpdate();
    else await i.deferReply(PRIVATE);
    const view =
      game === "dice"
        ? dicePicker(currency, bet)
        : game === "slots"
          ? await spin(i, currency.id, bet)
          : game === "wheel"
            ? await spinWheel(i, currency.id, bet)
            : game === "plinko"
              ? await dropPlinko(i, currency.id, bet)
              : game === "roulette"
                ? roulettePicker(currency, bet)
                : await deal(i, currency.id, bet);
    await i.editReply(view);
  } catch (err) {
    await replyError(i, err);
  }
}

/** /play dice|slots|blackjack|wheel|roulette|plinko. */
export async function playCasinoCommand(i: ChatInputCommandInteraction, game: CasinoGame) {
  const currencyId = i.options.getString("currency", true);
  const bet = i.options.getInteger("bet", true);
  await i.deferReply(PRIVATE);
  if (game === "dice") await i.editReply(await rollDice(i, currencyId, bet, (i.options.getString("pick", true) as DicePick) ?? "over"));
  else if (game === "slots") await i.editReply(await spin(i, currencyId, bet));
  else if (game === "wheel") await i.editReply(await spinWheel(i, currencyId, bet));
  else if (game === "plinko") await i.editReply(await dropPlinko(i, currencyId, bet));
  else if (game === "roulette") {
    const n = i.options.getInteger("number");
    await i.editReply(await spinRoulette(i, currencyId, bet, n != null ? `n${n}` : i.options.getString("pick", true)));
  }
  else await i.editReply(await deal(i, currencyId, bet));
}

/** Idle blackjack hands stand on their own every minute, so no bet stays stuck. */
export function startHandExpiry(_client: Client<true>) {
  setInterval(() => {
    expireHands().catch((e) => console.error("Blackjack expiry error", e));
  }, 60_000);
}
