import { describe, expect, it } from "vitest";
import { DICE_BETS, blackjackGross, handTotal, isNatural, newShoe, slotsMultiplier, slotsReturnRate, withEdge } from "../src/casino";

describe("casino odds", () => {
  it("dice pays the true odds of two dice", () => {
    for (const bet of Object.values(DICE_BETS)) {
      let wins = 0;
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (bet.wins(a + b)) wins++;
      expect((wins / 36) * (bet.mult / 100)).toBeCloseTo(1, 10);
    }
  });

  it("slots give back about 98.5% before the edge", () => {
    const r = slotsReturnRate();
    expect(r).toBeGreaterThan(0.97);
    expect(r).toBeLessThan(1);
  });

  it("slots score triples, pairs and misses", () => {
    expect(slotsMultiplier([5, 5, 5])).toMatchObject({ kind: "triple", mult: 10000 });
    expect(slotsMultiplier([2, 0, 2])).toMatchObject({ kind: "pair", mult: 150 });
    expect(slotsMultiplier([0, 1, 2])).toMatchObject({ kind: "none", mult: 0 });
  });

  it("counts aces as 1 or 11", () => {
    expect(handTotal(["AS", "KH"])).toEqual({ total: 21, soft: true });
    expect(handTotal(["AS", "AH", "9C"])).toEqual({ total: 21, soft: true });
    expect(handTotal(["AS", "KH", "5C"])).toEqual({ total: 16, soft: false });
    expect(isNatural(["AS", "QD"])).toBe(true);
    expect(isNatural(["7S", "7D", "7C"])).toBe(false);
  });

  it("builds a full four-deck shoe", () => {
    const shoe = newShoe();
    expect(shoe).toHaveLength(208);
    expect(new Set(shoe).size).toBe(52);
  });

  it("takes the edge from profit only", () => {
    expect(withEdge(100, 250, 10)).toBe(235);
    expect(withEdge(100, 100, 20)).toBe(100);
    expect(withEdge(100, 0, 20)).toBe(0);
    expect(blackjackGross("blackjack", 100)).toBe(250);
    expect(blackjackGross("push", 100)).toBe(100);
  });
});
