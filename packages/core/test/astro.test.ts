import { describe, expect, it } from "vitest";
import { LOOKS, WHEEL, applyBoost, applyCheckIn, applyEquip, applySpin, astroView, checkInPoints, cleanAstro, earnsSpin, emptyAstro } from "../src/astro";

const DAY = 86_400_000;
const T0 = Date.parse("2026-12-01T15:00:00Z");

describe("KOBA Astro", () => {
  it("has the same wheel odds as Rivals (adds up to 100)", () => {
    expect(WHEEL.reduce((n, p) => n + p.weight, 0)).toBe(100);
    expect(WHEEL).toHaveLength(8);
  });

  it("pays more each day of the week and gives spins on day 7 and 30", () => {
    expect(checkInPoints(1)).toBe(10);
    expect(checkInPoints(7)).toBe(50);
    expect(checkInPoints(8)).toBe(13);
    expect([7, 14, 30].every(earnsSpin)).toBe(true);
    expect(earnsSpin(6)).toBe(false);
  });

  it("counts one check-in a day and grows the streak", () => {
    const a = emptyAstro();
    expect(applyCheckIn(a, T0, "UTC").counted).toBe(true);
    expect(applyCheckIn(a, T0 + 60_000, "UTC").counted).toBe(false);
    for (let d = 1; d < 7; d++) applyCheckIn(a, T0 + d * DAY, "UTC");
    expect(a.streak?.current).toBe(7);
    expect(a.spins).toBe(1);
    expect(a.points).toBeGreaterThan(0);
    expect(astroView(a, T0 + 6 * DAY, "UTC").streak.checkedInToday).toBe(true);
  });

  it("forgives one missed day, then starts again", () => {
    const a = emptyAstro();
    applyCheckIn(a, T0, "UTC");
    applyCheckIn(a, T0 + 2 * DAY, "UTC");
    expect(a.streak?.current).toBe(2);
    applyCheckIn(a, T0 + 4 * DAY, "UTC");
    expect(a.streak?.current).toBe(1);
  });

  it("spins only with a free spin, and a look prize can be worn", () => {
    const a = emptyAstro();
    expect(() => applySpin(a, T0)).toThrow(/No spins/);
    a.spins = 1;
    const lookPocket = WHEEL.findIndex((p) => p.prize.type === "look");
    const { won } = applySpin(a, T0, () => lookPocket, () => 0);
    expect(won.type).toBe("look");
    expect(a.owned).toEqual([LOOKS[0]!.id]);
    applyEquip(a, "frame", LOOKS[0]!.id);
    expect(astroView(a, T0).card?.frame).toEqual(LOOKS[0]!.colors);
    expect(() => applyEquip(a, "ring", "ring-gold")).toThrow(/Win this look/);
    applyEquip(a, "frame", null);
    expect(astroView(a, T0).card).toBeNull();
  });

  it("boosts stack for an hour each", () => {
    const a = emptyAstro();
    expect(() => applyBoost(a, T0)).toThrow();
    a.boosts = 2;
    applyBoost(a, T0);
    applyBoost(a, T0);
    expect(a.boostUntil).toBe(T0 + 2 * 3_600_000);
  });

  it("drops unknown or unowned looks from stored state", () => {
    const a = cleanAstro({ owned: ["frame-gold", "nope"], equipped: { frame: "frame-gold", ring: "ring-gold", name: "frame-gold" } as never, points: -5 });
    expect(a.owned).toEqual(["frame-gold"]);
    expect(a.equipped).toEqual({ frame: "frame-gold" });
    expect(a.points).toBe(0);
  });
});

describe("moving Rivals progress in", () => {
  it("adds up once and keeps the stronger streak", async () => {
    const { mergeAstro } = await import("../src/astro");
    const a = emptyAstro();
    a.points = 100;
    a.owned = ["frame-gold"];
    const rivals = { points: 50, lifetime: 80, spins: 1, owned: ["ring-fire", "nope"], equipped: { ring: "ring-fire" }, streak: { current: 9, longest: 9, lastDay: "2026-12-01", lastAt: T0, milestones: { 3: 1, 7: 2 } } };
    expect(mergeAstro(a, "rivals", rivals, T0)).toBe(true);
    expect(a.points).toBe(150);
    expect(a.spins).toBe(1);
    expect(a.owned.sort()).toEqual(["frame-gold", "ring-fire"]);
    expect(a.equipped.ring).toBe("ring-fire");
    expect(a.streak?.current).toBe(9);
    expect(mergeAstro(a, "rivals", rivals, T0)).toBe(false);
    expect(a.points).toBe(150);
    expect(cleanAstro(a).merged).toEqual(["rivals"]);
  });
});
