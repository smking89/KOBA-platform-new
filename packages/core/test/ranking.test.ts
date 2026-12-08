import { describe, expect, it } from "vitest";
import { decayed, expected, killPoints, levelFor, softReset, tierFor } from "../src/ranking";

const base = { killer: 1000, victim: 1000, killerFights: 50, victimFights: 50, streak: 1, pairKills: 0 };

describe("KOBA Score", () => {
  it("pays more for beating a stronger player", () => {
    expect(expected(1000, 1000)).toBeCloseTo(0.5);
    expect(killPoints(base).points).toBe(12);
    expect(killPoints({ ...base, victim: 1400 }).points).toBeGreaterThan(20);
    expect(killPoints({ ...base, victim: 700 }).points).toBeLessThan(5);
    expect(killPoints({ ...base, killerFights: 5 }).points).toBe(16);
  });
  it("adds a capped streak bonus", () => {
    expect(killPoints({ ...base, streak: 5 }).points).toBe(16);
    expect(killPoints({ ...base, streak: 50 }).points).toBe(22);
  });
  it("stops kill farming and new or far-below victims", () => {
    expect(killPoints({ ...base, pairKills: 1 }).points).toBe(6);
    expect(killPoints({ ...base, pairKills: 2 }).points).toBe(3);
    expect(killPoints({ ...base, pairKills: 5 }).points).toBe(0);
    expect(killPoints({ ...base, victimFights: 3 }).points).toBe(0);
    expect(killPoints({ ...base, killer: 1700, victim: 1000 }).points).toBe(0);
  });
  it("names tiers and divisions", () => {
    expect(tierFor(1500, 3).label).toBe("Unranked");
    expect(tierFor(1000, 20).tier).toBe("Bronze");
    expect(tierFor(1260, 20).label).toBe("Gold I");
    expect(tierFor(1390, 20).label).toBe("Gold III");
    expect(tierFor(2100, 20).tier).toBe("KOBA Elite");
  });
  it("levels, seasons and decay", () => {
    expect([levelFor(0), levelFor(100), levelFor(399), levelFor(400)]).toEqual([1, 2, 2, 3]);
    expect(softReset(1600)).toBe(1300);
    expect(softReset(800)).toBe(900);
    expect(decayed(1600, 7)).toBe(1600);
    expect(decayed(1600, 8)).toBeLessThan(1600);
    expect(decayed(1410, 400)).toBe(1400);
    expect(decayed(1300, 100)).toBe(1300);
  });
});
