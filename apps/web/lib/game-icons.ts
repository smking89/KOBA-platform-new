import type { GameId } from "@kobabot/core";
import type { IconName } from "@/components/Icon";

/** One white line icon per game. Game art (coin faces and so on) is only used inside the games. */
export const GAME_ICON: Record<GameId, IconName> = {
  coinflip: "coin",
  duel: "duel",
  dice: "dice",
  slots: "slots",
  blackjack: "cards",
  crash: "crash",
  mines: "mines",
  scratch: "scratch",
  wheel: "wheel",
  roulette: "roulette",
  plinko: "plinko",
  lastcard: "cards",
  tower: "tower",
  minefield: "minefield",
  defuse: "defuse",
  range: "range",
  lootbox: "lootbox",
  itemspin: "itemspin",
  ticket: "ticket",
  jackpot: "jackpot",
  raffle: "raffle",
  trivia: "trivia",
  heist: "heist",
};
