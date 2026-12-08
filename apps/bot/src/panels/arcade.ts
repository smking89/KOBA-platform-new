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
  type MessageComponentInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import {
  DEFUSE_WIRES,
  HEIST_TARGETS,
  ITEM_TIERS,
  LAST_CARD_COLOURS,
  LAST_CARD_WIN,
  LOOT_BOXES,
  MINEFIELD_LANES,
  MINEFIELD_ROWS,
  MINES_CHOICES,
  MINES_TILES,
  RAFFLE_MAX_TICKETS,
  RAFFLE_MINUTES,
  RANGE_GUNS,
  RANGE_SHOTS,
  TICKET_PAYS,
  TOWER_SURVIVAL,
  UserError,
  crashNow,
  defuseMultiplier,
  expireSessions,
  gameCurrencies,
  getGameRules,
  getItem,
  heistChance,
  heistMultiplier,
  joinGroup,
  lcFits,
  lcName,
  loadGroup,
  minefieldMultiplier,
  minesMultiplier,
  openSession,
  playItemSpin,
  playLootBox,
  playRange,
  playTicket,
  prisma,
  rangeShare,
  resolveDueGroups,
  sessionMove,
  setGroupMessage,
  startGroup,
  startSession,
  towerMultiplier,
  type CrashState,
  type Currency,
  type DefuseState,
  type GameId,
  type GameSession,
  type GroupView,
  type HeistTarget,
  type LastCardState,
  type LcColour,
  type LootBoxId,
  type MinefieldState,
  type MinesState,
  type RangeGun,
  type ScratchState,
  type SessionGameId,
  type TowerState,
} from "@kobabot/core";
import { iconText, type IconName } from "../icons";
import { renderBadge, renderLastCard, renderPrize } from "../render";
import { PRIVATE, button, cid, embed, formatAmount, replyError } from "../ui";

/**
 * The arcade: every game after the first eight. customIds start kb:a:
 *   go:<game>[:<cur>]          open a game (currency, then the bet)
 *   cur:<game>                 currency select
 *   bm:<game>:<cur>            bet modal (group games: entry)
 *   rg:<cur>:<bet>:<gun>       range: fire
 *   lb:<cur>:<bet>:<box>       loot box: open
 *   tk:<cur>:<bet>:<n>         lucky ticket: pull
 *   is:<cur>                   item spin
 *   ss:<game>:<cur>:<bet>[:x]  start a session game (x = mines count or crash auto cash out in hundredths)
 *   m:<session>:<version>:<mv> a move
 *   gp:<game>:<cur>:<entry>:<x> post a group round (x = raffle minutes or heist target)
 *   gj:<round>                 join (jackpot and raffle open a modal)
 *   gm:<round>                 jackpot/raffle join modal
 *   ga:<round>:<pick>          trivia answer
 */
export const ARCADE_GAMES = ["crash", "mines", "scratch", "tower", "minefield", "defuse", "range", "lootbox", "itemspin", "ticket", "lastcard", "jackpot", "raffle", "heist", "trivia"] as const;
export type ArcadeGame = (typeof ARCADE_GAMES)[number];
export const isArcade = (g: string | undefined): g is ArcadeGame => (ARCADE_GAMES as readonly string[]).includes(g ?? "");
const GROUP = new Set(["jackpot", "raffle", "heist", "trivia"]);

export const ARCADE_NAMES: Record<ArcadeGame, string> = {
  crash: "Crash",
  mines: "Mines",
  scratch: "Scratch card",
  tower: "Tower",
  minefield: "Minefield",
  defuse: "Defuse",
  range: "Range",
  lootbox: "Loot box",
  itemspin: "Item spin",
  ticket: "Lucky ticket",
  lastcard: "Last Card",
  jackpot: "Jackpot",
  raffle: "Raffle",
  heist: "Heist",
  trivia: "Trivia",
};

export const ARCADE_BLURBS: Record<ArcadeGame, string> = {
  crash: "Cash out before it crashes",
  mines: "Find gems, dodge the mines",
  scratch: "Find 3 scrap piles fast",
  tower: "Climb, cash out any time",
  minefield: "Cross 8 rows of traps",
  defuse: "Cut the safe wires",
  range: "5 shots, every hit pays",
  lootbox: "Open a crate",
  itemspin: "Win a real Rust item",
  ticket: "Match your lucky number",
  lastcard: "Shed your hand before the dealer",
  jackpot: "Biggest share, best odds",
  raffle: "Buy tickets, one wins the pot",
  heist: "Team up for a raid",
  trivia: "First right answer wins",
};

const amount = (c: Pick<Currency, "emoji" | "name">, n: number) => `${c.emoji ? c.emoji + " " : ""}**${formatAmount(n)} ${c.name}**`;
const row = (...b: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(...b);
const x2 = (n: number) => `${Math.floor(n * 100) / 100}x`;
type Player = { guildId: string | null; user: { id: string }; channelId: string | null };
type View = { embeds: ReturnType<typeof embed>[]; components: ActionRowBuilder<any>[]; files: AttachmentBuilder[]; attachments: [] };
const view = (e: ReturnType<typeof embed>, components: ActionRowBuilder<any>[] = [], files: AttachmentBuilder[] = []): View => ({ embeds: [e], components, files, attachments: [] });

async function playable(guildId: string, game: ArcadeGame) {
  const rules = await getGameRules(guildId, game as GameId);
  if (!rules.enabled) throw new UserError("game_off", "This game is switched off here.");
  const currencies = await gameCurrencies(guildId, rules);
  if (currencies.length === 0) throw new UserError("no_currency", "No currency can be used for this game yet. Ask an admin.");
  return { rules, currencies };
}

function betModal(game: ArcadeGame, currency: Currency, min: number, max: number) {
  const label = game === "raffle" ? "Ticket price" : GROUP.has(game) && game !== "jackpot" ? "Entry for each player" : "Bet";
  return new ModalBuilder()
    .setCustomId(cid("a", "bm", game, currency.id))
    .setTitle(`${ARCADE_NAMES[game]}: ${currency.name}`.slice(0, 45))
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder().setCustomId("bet").setLabel(`${label} (${formatAmount(min)} to ${formatAmount(max)})`.slice(0, 45)).setStyle(TextInputStyle.Short).setMaxLength(12).setRequired(true),
      ),
    );
}

const againRow = (game: ArcadeGame, currencyId: string, again: ButtonBuilder) => row(again, button(cid("a", "go", game, currencyId), "Change bet", "balance"));

function result(r: { won: boolean; push: boolean; payout: number; balance: number; currency: Currency }, bet: number) {
  const net = r.won ? `You won ${amount(r.currency, r.payout - bet)}.` : r.push ? "Your bet came back." : r.payout > 0 ? `You got back ${amount(r.currency, r.payout)} of your bet.` : `You lost ${amount(r.currency, bet)}.`;
  return `${net}\nBalance: ${amount(r.currency, r.balance)}`;
}

// =====================================================================================
// Instant games
// =====================================================================================

function rangePicker(currency: Currency, bet: number): View {
  const lines = (Object.keys(RANGE_GUNS) as RangeGun[]).map((g) => `**${RANGE_GUNS[g].label}**: hits ${RANGE_GUNS[g].accuracy}% of the time, each hit pays ${rangeShare(g)}x`);
  return view(
    embed().setTitle(`${iconText("range")}Range`).setDescription(`Bet: ${amount(currency, bet)}\n\nPick a gun and fire ${RANGE_SHOTS} shots. Every hit pays its share of your bet.\n\n${lines.join("\n")}`),
    [row(...(Object.keys(RANGE_GUNS) as RangeGun[]).map((g) => button(cid("a", "rg", currency.id, String(bet), g), RANGE_GUNS[g].label, "range", ButtonStyle.Danger)))],
  );
}

async function fireRange(i: Player, currencyId: string, bet: number, gun: RangeGun): Promise<View> {
  const r = await playRange({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, channelId: i.channelId, gun });
  const shots = r.outcome.shots.map((h) => (h ? "Hit" : "Miss")).join(", ");
  return view(
    embed().setTitle(`${r.outcome.hits} of ${RANGE_SHOTS} on target`).setDescription(`${RANGE_GUNS[gun].label}: ${shots}.\n${result(r, bet)}`),
    [row(button(cid("a", "rg", currencyId, String(bet), gun), "Fire again", "range", ButtonStyle.Danger), button(cid("a", "rgp", currencyId, String(bet)), "Change gun", "range"), button(cid("a", "go", "range", currencyId), "Change bet", "balance"))],
  );
}

const CRATE_BADGE: Record<LootBoxId, string> = { green: "bronze-6", blue: "sapphire-6", gold: "gold-6", red: "ruby-6", elite: "amethyst-6", locked: "onyx-6" };

function cratePicker(currency: Currency, bet: number): View {
  const ids = Object.keys(LOOT_BOXES) as LootBoxId[];
  return view(
    embed().setTitle(`${iconText("lootbox")}Loot box`).setDescription(`Bet: ${amount(currency, bet)}\n\nPick a crate. Each one gives back the same on average; they only differ in how big and how rare the wins are.\n\n${ids.map((b) => `**${LOOT_BOXES[b].label}**: ${LOOT_BOXES[b].blurb}`).join("\n")}`),
    [row(...ids.slice(0, 3).map((b) => button(cid("a", "lb", currency.id, String(bet), b), LOOT_BOXES[b].label, "lootbox", ButtonStyle.Danger))), row(...ids.slice(3).map((b) => button(cid("a", "lb", currency.id, String(bet), b), LOOT_BOXES[b].label, "lootbox", ButtonStyle.Danger)))],
  );
}

async function openCrate(i: Player, currencyId: string, bet: number, box: LootBoxId): Promise<View> {
  const r = await playLootBox({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, channelId: i.channelId, box });
  return view(
    embed().setTitle(`${LOOT_BOXES[box].label}: ${r.outcome.prize}`).setDescription(`${r.mult > 0 ? `It pays ${x2(r.mult / 100)}.` : "Nothing inside."}\n${result(r, bet)}`).setThumbnail("attachment://crate.png"),
    [row(button(cid("a", "lb", currencyId, String(bet), box), "Open another", "lootbox", ButtonStyle.Danger), button(cid("a", "lbp", currencyId, String(bet)), "Change crate", "lootbox"), button(cid("a", "go", "lootbox", currencyId), "Change bet", "balance"))],
    [new AttachmentBuilder(await renderBadge(CRATE_BADGE[box]), { name: "crate.png" })],
  );
}

function ticketPicker(currency: Currency, bet: number): View {
  const n = (k: number) => button(cid("a", "tk", currency.id, String(bet), String(k)), String(k), undefined, ButtonStyle.Secondary);
  return view(
    embed().setTitle(`${iconText("ticket")}Lucky ticket`).setDescription(`Bet: ${amount(currency, bet)}\n\nPick your lucky number. The ticket shows three numbers from 1 to 9. One match pays ${TICKET_PAYS[1]}x, two pay ${TICKET_PAYS[2]}x, three pay ${TICKET_PAYS[3]}x.`),
    [row(n(1), n(2), n(3), n(4), n(5)), row(n(6), n(7), n(8), n(9))],
  );
}

async function pullTicket(i: Player, currencyId: string, bet: number, lucky: number): Promise<View> {
  const r = await playTicket({ guildId: i.guildId!, discordId: i.user.id, currencyId, bet, channelId: i.channelId, lucky });
  const { numbers, matches } = r.outcome;
  return view(
    embed().setTitle(matches ? `${matches} match${matches === 1 ? "" : "es"}!` : "No match").setDescription(`Your number: **${lucky}**. The ticket shows **${numbers.join("  ")}**.\n${result(r, bet)}`),
    [row(button(cid("a", "tk", currencyId, String(bet), String(lucky)), `Again: ${lucky}`, "ticket", ButtonStyle.Danger), button(cid("a", "tkp", currencyId, String(bet)), "Change number", "ticket"), button(cid("a", "go", "ticket", currencyId), "Change bet", "balance"))],
  );
}

const TIER_BADGE: Record<string, string> = { common: "bronze-3", uncommon: "silver-6", rare: "sapphire-9", epic: "amethyst-12", legendary: "master-12" };

async function spinItem(i: Player, currencyId: string): Promise<View> {
  const r = await playItemSpin({ guildId: i.guildId!, discordId: i.user.id, currencyId, channelId: i.channelId, itemName: (s) => getItem(s)?.name ?? s });
  const tier = ITEM_TIERS.find((t) => t.id === r.tier)!;
  const label = `${r.item.quantity > 1 ? `${r.item.quantity} x ` : ""}${r.name}`;
  return view(
    embed()
      .setTitle(`${tier.label}: ${label}`)
      .setDescription(`The spin cost ${amount(r.currency, r.bet)}. Your prize is in your bag: open **Bag** on the player panel or use \`/bag\` to claim it to a server.\nBalance: ${amount(r.currency, r.balance)}`)
      .setImage("attachment://prize.png"),
    [row(button(cid("a", "is", currencyId), "Spin again", "itemspin", ButtonStyle.Danger))],
    [new AttachmentBuilder(await renderPrize(r.item.shortname, label, TIER_BADGE[r.tier]!), { name: "prize.png" })],
  );
}

// =====================================================================================
// Session games
// =====================================================================================

const mv = (s: GameSession, move: string) => cid("a", "m", s.id, String(s.version), move);

function header(s: GameSession, currency: Currency, title: string, lines: string[], balance: number | null) {
  const done = s.status === "DONE";
  const out = [`Bet: ${amount(currency, s.bet)}`, ...lines];
  if (done) {
    out.push(s.payout > s.bet ? `You won ${amount(currency, s.payout - s.bet)}.` : s.payout === s.bet ? "Your bet came back." : s.payout > 0 ? `You got back ${amount(currency, s.payout)}.` : `You lost ${amount(currency, s.bet)}.`);
    if (balance != null) out.push(`Balance: ${amount(currency, balance)}`);
  }
  return embed().setTitle(title).setDescription(out.join("\n"));
}

const endRow = (s: GameSession, game: SessionGameId, extra = "") => row(button(cid("a", "ss", game, s.currencyId, String(s.bet), ...(extra ? [extra] : [])), "Play again", game as IconName, ButtonStyle.Danger), button(cid("a", "go", game, s.currencyId), "Change bet", "balance"));

async function sessionView(s: GameSession, currency: Currency, balance: number | null): Promise<View> {
  const done = s.status === "DONE";
  const game = s.game as SessionGameId;
  if (game === "mines") {
    const st = s.state as MinesState;
    const rows: ActionRowBuilder<ButtonBuilder>[] = [];
    for (let r = 0; r < 4; r++) {
      const b: ButtonBuilder[] = [];
      for (let c = 0; c < 5; c++) {
        const n = r * 5 + c;
        const open = st.revealed.includes(n);
        const mine = st.mines.includes(n);
        if (done && mine) b.push(button(cid("a", "x", s.id, String(n)), "​", "mines", n === st.hit ? ButtonStyle.Danger : ButtonStyle.Secondary).setDisabled(true));
        else if (open) b.push(button(cid("a", "x", s.id, String(n)), "​", "gem", ButtonStyle.Success).setDisabled(true));
        else b.push(button(done ? cid("a", "x", s.id, String(n)) : mv(s, `c${n}`), "?", undefined, ButtonStyle.Secondary).setDisabled(done));
      }
      rows.push(row(...b));
    }
    const k = st.revealed.length;
    const lines = [`${st.count} mines. Safe tiles found: ${k}. Now: **${x2(minesMultiplier(k, st.count))}**${done ? "" : `, next: ${x2(minesMultiplier(k + 1, st.count))}`}.`];
    rows.push(done ? endRow(s, "mines", String(st.count)) : row(button(mv(s, "x"), `Cash out ${x2(minesMultiplier(k, st.count))}`, "cashout", ButtonStyle.Success).setDisabled(k === 0)));
    return view(header(s, currency, done ? (st.hit != null ? "Boom. You hit a mine." : "Cashed out") : `${iconText("mines")}Mines`, lines, balance), rows);
  }
  if (game === "scratch") {
    const st = s.state as ScratchState;
    const rows = [0, 1, 2].map((r) =>
      row(
        ...[0, 1, 2].map((c) => {
          const n = r * 3 + c;
          const open = st.revealed.includes(n) || done;
          const hit = st.targets.includes(n);
          if (open) return button(cid("a", "x", s.id, String(n)), hit ? "Scrap" : "Junk", hit ? "gem" : undefined, hit ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(true);
          return button(mv(s, `c${n}`), "Scratch", "scratch", ButtonStyle.Primary);
        }),
      ),
    );
    if (done) rows.push(endRow(s, "scratch"));
    const lines = [`Find all 3 scrap piles. Found: **${st.found}** of 3 in ${st.revealed.length} scratch${st.revealed.length === 1 ? "" : "es"}.`, "Done in 3 pays 20x, 4 pays 7x, 5 pays 3x, 6 pays 1x, 7 pays 0.4x, 8 pays 0.2x, 9 pays 0.1x."];
    return view(header(s, currency, done ? "Card finished" : `${iconText("scratch")}Scratch card`, lines, balance), rows);
  }
  if (game === "minefield") {
    const st = s.state as MinefieldState;
    const step = st.path.length;
    const lines = [`Row ${Math.min(step + 1, MINEFIELD_ROWS)} of ${MINEFIELD_ROWS}. One tile in each row hides a trap. Now: **${x2(minefieldMultiplier(step))}**${done ? "" : `, next: ${x2(minefieldMultiplier(step + 1))}`}.`];
    if (step > 0) lines.push(`Your path: ${st.path.map((l) => l + 1).join(", ")}`);
    const comps = done
      ? [endRow(s, "minefield")]
      : [row(...Array.from({ length: MINEFIELD_LANES }, (_, l) => button(mv(s, `l${l}`), `Tile ${l + 1}`, "minefield", ButtonStyle.Secondary))), row(button(mv(s, "x"), `Cash out ${x2(minefieldMultiplier(step))}`, "cashout", ButtonStyle.Success).setDisabled(step === 0))];
    return view(header(s, currency, done ? (st.hit != null ? `Trap on tile ${st.hit + 1}.` : step === MINEFIELD_ROWS ? "You crossed the field!" : "Cashed out") : `${iconText("minefield")}Minefield`, lines, balance), comps);
  }
  if (game === "defuse") {
    const st = s.state as DefuseState;
    const k = st.cut.filter((w) => w !== st.live || !st.boom).length;
    const wires = Array.from({ length: DEFUSE_WIRES }, (_, w) => {
      const cut = st.cut.includes(w);
      if (done || cut) return button(cid("a", "x", s.id, String(w)), `Wire ${w + 1}`, done && w === st.live ? "mines" : undefined, cut ? (w === st.live ? ButtonStyle.Danger : ButtonStyle.Success) : ButtonStyle.Secondary).setDisabled(true);
      return button(mv(s, `w${w}`), `Wire ${w + 1}`, "defuse", ButtonStyle.Secondary);
    });
    const lines = [`One of ${DEFUSE_WIRES} wires is live. Safe cuts: ${k}. Now: **${x2(defuseMultiplier(k))}**${done ? "" : `, next: ${x2(defuseMultiplier(k + 1))}`}.`];
    const comps = [row(...wires.slice(0, 3)), row(...wires.slice(3))];
    comps.push(done ? endRow(s, "defuse") : row(button(mv(s, "x"), `Cash out ${x2(defuseMultiplier(k))}`, "cashout", ButtonStyle.Success).setDisabled(k === 0)));
    return view(header(s, currency, done ? (st.boom ? "Boom. That was the live wire." : k === DEFUSE_WIRES - 1 ? "Defused!" : "Cashed out") : `${iconText("defuse")}Defuse`, lines, balance), comps);
  }
  if (game === "tower") {
    const st = s.state as TowerState;
    const next = TOWER_SURVIVAL[st.floor];
    const lines = [`Floor ${st.floor} of ${TOWER_SURVIVAL.length}. Now: **${x2(towerMultiplier(st.floor))}**.`];
    if (!done && next) lines.push(`Next floor: ${Math.round(next * 100)}% chance, pays ${x2(towerMultiplier(st.floor + 1))}.`);
    const comps = done ? [endRow(s, "tower")] : [row(button(mv(s, "u"), "Climb", "tower", ButtonStyle.Danger), button(mv(s, "x"), `Cash out ${x2(towerMultiplier(st.floor))}`, "cashout", ButtonStyle.Success).setDisabled(st.floor === 0))];
    const badge = st.floor > 0 ? `gold-${Math.min(12, Math.round((st.floor / TOWER_SURVIVAL.length) * 12))}` : "bronze-1";
    return view(
      header(s, currency, done ? (st.fell ? `You fell from floor ${st.floor + 1}.` : st.floor === TOWER_SURVIVAL.length ? "Top of the tower!" : "Cashed out") : `${iconText("tower")}Tower`, lines, balance).setThumbnail("attachment://floor.png"),
      comps,
      [new AttachmentBuilder(await renderBadge(badge), { name: "floor.png" })],
    );
  }
  if (game === "crash") {
    const st = s.state as CrashState;
    const now = crashNow(st);
    const lines = done
      ? [st.cashedAt ? `Cashed out at **${x2(st.cashedAt)}**. It crashed at ${x2(st.point)}.` : `It crashed at **${x2(st.point)}**.`]
      : [`**${x2(now.x)}** and climbing.`, st.auto ? `Auto cash out at ${x2(st.auto)}.` : "Cash out before it crashes."];
    const comps = done ? [endRow(s, "crash", st.auto ? String(Math.round(st.auto * 100)) : "")] : [row(button(mv(s, "x"), `Cash out ${x2(now.x)}`, "cashout", ButtonStyle.Success))];
    return view(header(s, currency, done ? (st.cashedAt ? "Cashed out" : "Crashed") : `${iconText("crash")}Crash`, lines, balance), comps);
  }
  // Last Card
  const st = s.state as LastCardState;
  const lines = [...st.log];
  if (done) lines.unshift(st.winner === "player" ? `You played your last card! A win pays ${LAST_CARD_WIN}x.` : "The dealer went out first.");
  else lines.push("Your turn: play a card that matches the colour or value, or draw one.");
  const comps: ActionRowBuilder<any>[] = [];
  if (!done) {
    const options: { label: string; value: string }[] = [];
    st.player.forEach((c, idx) => {
      if (!lcFits(c, st)) return;
      if (c.c === "wild") for (const col of LAST_CARD_COLOURS) options.push({ label: `${lcName(c)}: choose ${col}`, value: `p${idx}-${col}` });
      else options.push({ label: lcName(c), value: `p${idx}` });
    });
    if (options.length)
      comps.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(cid("a", "lc", s.id, String(s.version))).setPlaceholder("Play a card").addOptions(options.slice(0, 25))));
    comps.push(row(button(mv(s, "d"), "Draw a card", "lastcard", options.length ? ButtonStyle.Secondary : ButtonStyle.Danger)));
  } else comps.push(endRow(s, "lastcard"));
  const png = renderLastCard({ top: st.pile[st.pile.length - 1]!, colour: st.colour, dealer: st.dealer.length, hand: st.player });
  return view(header(s, currency, done ? (st.winner === "player" ? "You win!" : "You lose.") : `${iconText("lastcard")}Last Card`, lines, balance).setImage("attachment://table.png"), comps, [new AttachmentBuilder(png, { name: "table.png" })]);
}

function parseMove(game: string, m: string): unknown {
  if (m === "x") return { cashout: true };
  if (m === "u") return { climb: true };
  if (m === "d") return { draw: true };
  const n = Number(m.slice(1).split("-")[0]);
  if (m[0] === "c") return { cell: n };
  if (m[0] === "l") return { lane: n };
  if (m[0] === "w") return { wire: n };
  if (m[0] === "p") {
    const colour = m.split("-")[1] as LcColour | undefined;
    return { play: n, ...(colour ? { colour } : {}) };
  }
  throw new UserError("bad_move", `Unknown move for ${game}.`);
}

/** Crash rounds on screen, so the ticker can redraw them. Interaction tokens last 15 minutes. */
const liveCrash = new Map<string, MessageComponentInteraction | ModalSubmitInteraction>();

async function begin(i: MessageComponentInteraction | ModalSubmitInteraction, game: SessionGameId, currencyId: string, bet: number, input: Record<string, unknown> = {}) {
  let v;
  try {
    v = await startSession(game, { guildId: i.guildId!, discordId: i.user.id, currencyId, bet, channelId: i.channelId, input });
  } catch (err) {
    // One already going: show it so the player can finish it.
    if (err instanceof UserError && err.code === "session_open") {
      const open = await openSession(i.guildId!, i.user.id, game);
      if (open) v = { session: open, currency: await prisma.currency.findUniqueOrThrow({ where: { id: open.currencyId } }), balance: null };
    }
    if (!v) throw err;
  }
  if (game === "crash") liveCrash.set(v.session.id, i);
  await i.editReply(await sessionView(v.session, v.currency, v.balance));
}

async function move(i: MessageComponentInteraction, id: string, version: number, m: string) {
  try {
    const s = await prisma.gameSession.findUnique({ where: { id } });
    const r = await sessionMove(id, i.user.id, version, parseMove(s?.game ?? "", m), new Date());
    if (r.session.game === "crash") (r.session.status === "DONE" ? liveCrash.delete(id) : liveCrash.set(id, i));
    await i.editReply(await sessionView(r.session, r.currency, r.balance));
  } catch (err) {
    if (err instanceof UserError && (err.code === "session_over" || err.code === "stale")) {
      const s = await prisma.gameSession.findUnique({ where: { id } });
      if (s && s.discordId === i.user.id) return void (await i.editReply(await sessionView(s, await prisma.currency.findUniqueOrThrow({ where: { id: s.currencyId } }), null)));
    }
    throw err;
  }
}

function startChoice(game: SessionGameId, currency: Currency, bet: number): View | null {
  if (game === "mines")
    return view(
      embed().setTitle(`${iconText("mines")}Mines`).setDescription(`Bet: ${amount(currency, bet)}\n\n${MINES_TILES} tiles. How many mines? More mines, bigger pays.`),
      [row(...MINES_CHOICES.map((n) => button(cid("a", "ss", "mines", currency.id, String(bet), String(n)), `${n} mines`, "mines", ButtonStyle.Danger)))],
    );
  if (game === "crash")
    return view(
      embed().setTitle(`${iconText("crash")}Crash`).setDescription(`Bet: ${amount(currency, bet)}\n\nThe multiplier climbs until it crashes. Press Cash out in time, or set an auto cash out now.`),
      [row(button(cid("a", "ss", "crash", currency.id, String(bet), "0"), "Launch", "crash", ButtonStyle.Danger), ...[150, 200, 300, 500].map((a) => button(cid("a", "ss", "crash", currency.id, String(bet), String(a)), `Auto ${a / 100}x`, "cashout")))],
    );
  return null;
}

// =====================================================================================
// Group games
// =====================================================================================

const TRIVIA_LETTERS = ["A", "B", "C", "D"];

async function groupView(g: GroupView): Promise<{ content: string; embeds: ReturnType<typeof embed>[]; components: ActionRowBuilder<ButtonBuilder>[]; allowedMentions: { parse: [] } }> {
  const open = g.status === "OPEN";
  const pot = g.entries.reduce((n, e) => n + e.amount, 0);
  const ends = `<t:${Math.floor(g.endsAt.getTime() / 1000)}:R>`;
  const st = g.state as Record<string, unknown>;
  const lines: string[] = [];
  let title = "";
  const comps: ActionRowBuilder<ButtonBuilder>[] = [];
  const cancelled = g.status === "CANCELLED" || st.result === "not_enough";
  if (g.game === "jackpot" || g.game === "raffle") {
    title = `${iconText(g.game as IconName)}${g.game === "jackpot" ? "Jackpot" : "Raffle"}`;
    lines.push(g.game === "jackpot" ? "Put in any amount. The more you put in, the better your chance to take the whole pot." : `Tickets cost ${amount(g.currency, g.entry)}. Up to ${RAFFLE_MAX_TICKETS} each. One ticket wins the pot.`);
    lines.push(`Pot: ${amount(g.currency, pot)} from ${g.entries.length} player${g.entries.length === 1 ? "" : "s"}.`);
    for (const e of [...g.entries].sort((a, b) => b.amount - a.amount).slice(0, 10)) lines.push(`<@${e.discordId}>: ${Math.round((e.amount / Math.max(1, pot)) * 100)}% chance${g.game === "raffle" ? ` (${e.pick} ticket${e.pick === 1 ? "" : "s"})` : ""}`);
    if (open) {
      lines.push(`Draw ${ends}.`);
      comps.push(row(button(cid("a", "gj", g.id), g.game === "jackpot" ? "Put in" : "Buy tickets", g.game as IconName, ButtonStyle.Danger)));
    } else if (cancelled) lines.push("Not enough players. Everyone got their coins back.");
    else lines.push(`**<@${g.winnerId}> wins ${amount(g.currency, g.payout)}!**`);
  } else if (g.game === "heist") {
    const target = st.target as HeistTarget;
    const n = Math.max(2, g.entries.length);
    title = `${iconText("heist")}Heist: ${HEIST_TARGETS[target].label}`;
    lines.push(`Entry: ${amount(g.currency, g.entry)} each. Bigger crews have better odds.`);
    lines.push(`Crew of ${g.entries.length}: ${g.entries.map((e) => `<@${e.discordId}>`).join(", ")}`);
    if (open) {
      lines.push(`With ${n} the chance is ${Math.round(heistChance(target, n) * 100)}% and each player gets ${x2(heistMultiplier(target, n))} back.`, `The job starts ${ends}.`);
      comps.push(row(button(cid("a", "gj", g.id), "Join the crew", "heist", ButtonStyle.Danger)));
    } else if (cancelled) lines.push("Not enough crew. Everyone got their coins back.");
    else lines.push(st.success ? `**The job worked!** Everyone got ${x2(Number(st.mult))} back.` : "**The job failed.** The crew lost their entry.");
  } else {
    const opts = st.options as string[];
    title = `${iconText("trivia")}Trivia`;
    lines.push(`**${st.q as string}**`, "", ...opts.map((o, k) => `${TRIVIA_LETTERS[k]}: ${o}`), "", `Each answer costs ${amount(g.currency, g.entry)}. First right answer takes the pot. One answer each.`);
    lines.push(`Pot: ${amount(g.currency, pot)} from ${g.entries.length} answer${g.entries.length === 1 ? "" : "s"}.`);
    if (open) {
      lines.push(`Closes ${ends}.`);
      comps.push(row(...opts.map((_, k) => button(cid("a", "ga", g.id, String(k)), TRIVIA_LETTERS[k]!, undefined, ButtonStyle.Secondary))));
    } else {
      lines.push(`Answer: **${TRIVIA_LETTERS[st.answer as number]}: ${opts[st.answer as number]}**.`);
      if (cancelled) lines.push("Not enough answers. Everyone got their coins back.");
      else if (st.result === "nobody_right") lines.push("Nobody got it. Everyone got their coins back.");
      else lines.push(`**<@${g.winnerId}> answered first and wins ${amount(g.currency, g.payout)}!**`);
    }
  }
  return { content: "", embeds: [embed().setTitle(title).setDescription(lines.join("\n"))], components: comps, allowedMentions: { parse: [] } };
}

async function postGroup(i: MessageComponentInteraction | ModalSubmitInteraction, game: "jackpot" | "raffle" | "heist" | "trivia", currencyId: string, entry: number, x?: string) {
  if (!i.channel?.isSendable()) throw new UserError("channel", "I can't post in this channel.");
  const g = await startGroup({ game, guildId: i.guildId!, channelId: i.channelId!, hostId: i.user.id, currencyId, entry, minutes: game === "raffle" ? Number(x) : undefined, target: game === "heist" ? (x as HeistTarget) : undefined });
  const msg = await i.channel.send(await groupView(g));
  await setGroupMessage(g.id, msg.id);
  await i.editReply(view(embed().setDescription(`${iconText("check")}${ARCADE_NAMES[game]} posted.${game === "jackpot" || game === "heist" ? ` Your ${amount(g.currency, entry)} is in.` : ""}`)));
}

function groupChoice(game: "raffle" | "heist", currency: Currency, entry: number): View {
  if (game === "raffle")
    return view(
      embed().setTitle(`${iconText("raffle")}Raffle`).setDescription(`Ticket price: ${amount(currency, entry)}\n\nHow long should it run?`),
      [row(...RAFFLE_MINUTES.map((m) => button(cid("a", "gp", "raffle", currency.id, String(entry), String(m)), m === 60 ? "1 hour" : `${m} minutes`, "clock", ButtonStyle.Danger)))],
    );
  return view(
    embed().setTitle(`${iconText("heist")}Heist`).setDescription(`Entry: ${amount(currency, entry)} each\n\nPick the target. Harder targets pay more when the job works.\n${(Object.keys(HEIST_TARGETS) as HeistTarget[]).map((t) => `**${HEIST_TARGETS[t].label}**: ${Math.round(heistChance(t, 2) * 100)}% with 2, pays ${x2(heistMultiplier(t, 2))}`).join("\n")}`),
    [row(...(Object.keys(HEIST_TARGETS) as HeistTarget[]).map((t) => button(cid("a", "gp", "heist", currency.id, String(entry), t), HEIST_TARGETS[t].label, "heist", ButtonStyle.Danger)))],
  );
}

async function refreshGroup(i: MessageComponentInteraction | ModalSubmitInteraction, g: GroupView) {
  if (!g.messageId) return;
  const channel = await i.client.channels.fetch(g.channelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  const msg = await channel.messages.fetch(g.messageId).catch(() => null);
  await msg?.edit(await groupView(g)).catch(() => {});
}

// =====================================================================================
// Handlers
// =====================================================================================

async function afterBet(i: ModalSubmitInteraction | MessageComponentInteraction, game: ArcadeGame, currency: Currency, bet: number) {
  if (game === "range") return i.editReply(rangePicker(currency, bet));
  if (game === "lootbox") return i.editReply(cratePicker(currency, bet));
  if (game === "ticket") return i.editReply(ticketPicker(currency, bet));
  if (game === "raffle" || game === "heist") return i.editReply(groupChoice(game, currency, bet));
  if (game === "jackpot" || game === "trivia") return postGroup(i, game, currency.id, bet);
  const choice = startChoice(game as SessionGameId, currency, bet);
  if (choice) return i.editReply(choice);
  return begin(i, game as SessionGameId, currency.id, bet);
}

export async function handleArcadeButton(i: ButtonInteraction, parts: string[]) {
  const step = parts[1];
  try {
    if (step === "go") {
      const game = parts[2];
      if (!isArcade(game)) return;
      return void (await openGame(i, game, parts[3]));
    }
    if (step === "gj") {
      const g = await loadGroup(parts[2]!);
      if (g.game === "jackpot" || g.game === "raffle") return void (await i.showModal(joinModal(g)));
      await i.deferReply(PRIVATE);
      const after = await joinGroup(g.id, i.user.id, {});
      await refreshGroup(i, after);
      return void (await i.editReply(view(embed().setDescription(`${iconText("check")}You're in the crew. ${amount(after.currency, after.entry)} is held until the job.`))));
    }
    if (step === "ga") {
      await i.deferReply(PRIVATE);
      const after = await joinGroup(parts[2]!, i.user.id, { pick: Number(parts[3]) });
      await refreshGroup(i, after);
      return void (await i.editReply(view(embed().setDescription(`${iconText("check")}Answer **${TRIVIA_LETTERS[Number(parts[3])]}** locked in. ${amount(after.currency, after.entry)} is held until it closes.`))));
    }
    if (step === "x") return void (await i.deferUpdate());
    await i.deferUpdate();
    const [, , a, b, c] = parts;
    if (step === "rg") await i.editReply(await fireRange(i, a!, Number(b), c as RangeGun));
    else if (step === "rgp") await i.editReply(rangePicker(await myCurrency(i, a!), Number(b)));
    else if (step === "lb") await i.editReply(await openCrate(i, a!, Number(b), c as LootBoxId));
    else if (step === "lbp") await i.editReply(cratePicker(await myCurrency(i, a!), Number(b)));
    else if (step === "tk") await i.editReply(await pullTicket(i, a!, Number(b), Number(c)));
    else if (step === "tkp") await i.editReply(ticketPicker(await myCurrency(i, a!), Number(b)));
    else if (step === "is") await i.editReply(await spinItem(i, a!));
    else if (step === "ss") {
      const game = a as SessionGameId;
      const extra = parts[5];
      const input = game === "mines" ? { mines: Number(extra ?? 3) } : game === "crash" ? { auto: extra && extra !== "0" ? Number(extra) / 100 : null } : {};
      // "Play again" on mines/crash keeps the choice; from the bet step it comes from the button.
      await begin(i, game, b!, Number(c), input);
    } else if (step === "m") await move(i, a!, Number(b), c!);
    else if (step === "gp") await postGroup(i, a as "raffle" | "heist", b!, Number(c), parts[5]);
  } catch (err) {
    if (step === "gj" || step === "ga") await (i.deferred || i.replied ? i.editReply({ embeds: [embed().setTitle("Can't do that").setDescription(err instanceof UserError ? err.message : "Something went wrong.")] }) : replyError(i, err)).catch(() => {});
    else await replyError(i, err);
  }
}

/** Opens a game from a button or the game list: currency, then the bet (item spin skips the bet). */
async function openGame(i: ButtonInteraction | StringSelectMenuInteraction, game: ArcadeGame, currencyId?: string) {
  const { rules, currencies } = await playable(i.guildId!, game);
  const chosen = currencies.find((c) => c.id === currencyId) ?? (currencies.length === 1 ? currencies[0] : undefined);
  if (game === "itemspin") {
    if (!chosen) return void (await i.reply({ ...picker(game, currencies, `Each spin costs ${formatAmount(rules.minBet)}. What do you pay with?`), ...PRIVATE }));
    if (i.message.flags.has("Ephemeral")) await i.deferUpdate();
    else await i.deferReply(PRIVATE);
    return void (await i.editReply(itemSpinIntro(chosen, rules.minBet)));
  }
  if (chosen) return void (await i.showModal(betModal(game, chosen, rules.minBet, rules.maxBet)));
  await i.reply({ ...picker(game, currencies, GROUP.has(game) ? "Which currency is this round for?" : "What do you want to bet?"), ...PRIVATE });
}

async function myCurrency(i: Player, id: string) {
  const c = await prisma.currency.findFirst({ where: { id, guildId: i.guildId! } });
  if (!c) throw new UserError("no_currency", "That currency can't be used here.");
  return c;
}

function picker(game: ArcadeGame, currencies: Currency[], prompt: string) {
  return {
    embeds: [embed().setDescription(prompt)],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(cid("a", "cur", game))
          .setPlaceholder("Pick a currency")
          .addOptions(currencies.slice(0, 25).map((c) => ({ label: c.name, value: c.id, ...(c.emoji ? { emoji: c.emoji } : {}) }))),
      ),
    ],
  };
}

function itemSpinIntro(currency: Currency, cost: number): View {
  return view(
    embed().setTitle(`${iconText("itemspin")}Item spin`).setDescription(`Each spin costs ${amount(currency, cost)} and always wins a real Rust item for your bag.\n\n${ITEM_TIERS.map((t) => `**${t.label}**: ${t.weight / 10}%`).join("\n")}`),
    [row(button(cid("a", "is", currency.id), "Spin", "itemspin", ButtonStyle.Danger))],
  );
}

function joinModal(g: GroupView) {
  const jackpot = g.game === "jackpot";
  return new ModalBuilder()
    .setCustomId(cid("a", "gm", g.id))
    .setTitle((jackpot ? `Jackpot: ${g.currency.name}` : `Raffle: tickets at ${formatAmount(g.entry)}`).slice(0, 45))
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder().setCustomId("bet").setLabel(jackpot ? "How much to put in" : `How many tickets (1 to ${RAFFLE_MAX_TICKETS})`).setStyle(TextInputStyle.Short).setMaxLength(12).setRequired(true),
      ),
    );
}

export async function handleArcadeSelect(i: StringSelectMenuInteraction, parts: string[]) {
  try {
    if (parts[1] === "pick") {
      const game = i.values[0];
      if (isArcade(game)) await openGame(i, game);
      return;
    }
    if (parts[1] === "lc") {
      await i.deferUpdate();
      return void (await move(i, parts[2]!, Number(parts[3]), i.values[0]!));
    }
    const game = parts[2];
    if (!isArcade(game)) return;
    const { rules, currencies } = await playable(i.guildId!, game);
    const currency = currencies.find((c) => c.id === i.values[0]);
    if (!currency) throw new UserError("no_currency", "That currency can't be used here.");
    if (game === "itemspin") return void (await i.update(itemSpinIntro(currency, rules.minBet)));
    await i.showModal(betModal(game, currency, rules.minBet, rules.maxBet));
  } catch (err) {
    await replyError(i, err);
  }
}

export async function handleArcadeModal(i: ModalSubmitInteraction, parts: string[]) {
  try {
    const n = Number(i.fields.getTextInputValue("bet").replace(/[,\s]/g, ""));
    if (!Number.isInteger(n) || n <= 0) throw new UserError("bad_bet", "Enter a whole number above 0.");
    if (parts[1] === "gm") {
      await i.deferReply(PRIVATE);
      const after = await joinGroup(parts[2]!, i.user.id, { amount: n });
      await refreshGroup(i, after);
      return void (await i.editReply(view(embed().setDescription(`${iconText("check")}${after.game === "jackpot" ? `${amount(after.currency, n)} is in the pot.` : `You bought ${n} ticket${n === 1 ? "" : "s"}.`} Good luck.`))));
    }
    const game = parts[2];
    if (!isArcade(game)) return;
    const { rules, currencies } = await playable(i.guildId!, game);
    const currency = currencies.find((c) => c.id === parts[3]);
    if (!currency) throw new UserError("no_currency", "That currency can't be used here.");
    if (n < rules.minBet || n > rules.maxBet) throw new UserError("bet_range", `Enter between ${formatAmount(rules.minBet)} and ${formatAmount(rules.maxBet)}.`);
    if (i.isFromMessage() && i.message?.flags.has("Ephemeral")) await i.deferUpdate();
    else await i.deferReply(PRIVATE);
    await afterBet(i, game, currency, n);
  } catch (err) {
    await replyError(i, err);
  }
}

/** The Games panel's list of every arcade game. */
export function arcadeMenu() {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(cid("a", "pick"))
      .setPlaceholder("More games")
      .addOptions(ARCADE_GAMES.map((g) => ({ label: ARCADE_NAMES[g], value: g, description: ARCADE_BLURBS[g] }))),
  );
}

/** /play game: opens any game by name. */
export async function playArcadeCommand(i: ChatInputCommandInteraction) {
  const game = i.options.getString("name", true);
  if (!isArcade(game)) throw new UserError("bad_game", "Pick a game from the list.");
  const { rules, currencies } = await playable(i.guildId!, game);
  if (game === "itemspin") {
    if (currencies.length === 1) return void (await i.reply({ ...itemSpinIntro(currencies[0]!, rules.minBet), ...PRIVATE }));
    return void (await i.reply({ ...picker(game, currencies, `Each spin costs ${formatAmount(rules.minBet)}. What do you pay with?`), ...PRIVATE }));
  }
  if (currencies.length === 1) return void (await i.showModal(betModal(game, currencies[0]!, rules.minBet, rules.maxBet)));
  await i.reply({ ...picker(game, currencies, "What do you want to bet?"), ...PRIVATE });
}

/**
 * Every 2 seconds: redraws running crash rounds, settles idle games and crashed rounds, and draws
 * group rounds whose time is up.
 */
export function startArcadeLoop(client: Client<true>) {
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const d of await expireSessions()) {
        const i = liveCrash.get(d.session.id);
        liveCrash.delete(d.session.id);
        if (i) await i.editReply(await sessionView(d.session, d.currency, d.balance)).catch(() => {});
      }
      for (const [id, i] of liveCrash) {
        if (Date.now() - i.createdTimestamp > 14 * 60_000) {
          liveCrash.delete(id);
          continue;
        }
        const s = await prisma.gameSession.findUnique({ where: { id } });
        if (!s || s.status !== "PLAYING") {
          liveCrash.delete(id);
          continue;
        }
        await i.editReply(await sessionView(s, await prisma.currency.findUniqueOrThrow({ where: { id: s.currencyId } }), null)).catch(() => {});
      }
      for (const g of await resolveDueGroups()) {
        if (!g.messageId) continue;
        const channel = await client.channels.fetch(g.channelId).catch(() => null);
        if (!channel?.isTextBased()) continue;
        const msg = await channel.messages.fetch(g.messageId).catch(() => null);
        await msg?.edit(await groupView(g)).catch(() => {});
      }
    } catch (e) {
      console.error("Arcade loop error", e);
    } finally {
      busy = false;
    }
  }, 2000);
}

