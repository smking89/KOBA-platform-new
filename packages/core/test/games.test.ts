import { describe, expect, it } from "vitest";
import { GAME_DEFAULTS, afterEdge, checkBetRules } from "../src/games";

const rules = { ...GAME_DEFAULTS, minBet: 10, maxBet: 100 };
const bet = (amount: number, extra: Partial<{ currencyId: string; channelId: string | null }> = {}) => ({ amount, currencyId: "c1", channelId: "ch1", ...extra });

describe("game rules", () => {
  it("enforce min and max bets", () => {
    expect(() => checkBetRules(rules, bet(9))).toThrow(/smallest/);
    expect(() => checkBetRules(rules, bet(101))).toThrow(/biggest/);
    expect(() => checkBetRules(rules, bet(10.5))).toThrow();
    expect(() => checkBetRules(rules, bet(50))).not.toThrow();
  });
  it("respect switched-off games, channels and currencies", () => {
    expect(() => checkBetRules({ ...rules, enabled: false }, bet(50))).toThrow(/switched off/);
    expect(() => checkBetRules({ ...rules, channelIds: ["ch2"] }, bet(50))).toThrow(/only be played/);
    expect(() => checkBetRules({ ...rules, currencyIds: ["c2"] }, bet(50))).toThrow(/currency/);
  });
  it("take the house edge from winnings only, capped at 20%", () => {
    expect(afterEdge(100, 0)).toBe(100);
    expect(afterEdge(100, 5)).toBe(95);
    expect(afterEdge(100, 90)).toBe(80);
    expect(afterEdge(7, 10)).toBe(7);
  });
});
