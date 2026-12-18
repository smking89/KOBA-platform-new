import { describe, expect, it } from "vitest";
import { LOOKS, PASS_LOOKS, WHEEL, WHEEL_LOOKS, LOOK_SETS, applyBoost, applyCheckIn, applyEquip, applySpin, applyTest, astroView, checkInPoints, cleanAstro, earnsSpin, emptyAstro } from "../src/astro";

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

describe("Astro pass (boost pack)", () => {
  const MON = Date.parse("2026-12-14T15:00:00Z"); // a Monday

  it("doubles check-in points and gives one extra spin each week", () => {
    const free = emptyAstro();
    const paid = { ...emptyAstro(), passUntil: MON + 30 * DAY };
    const f = applyCheckIn(free, MON, "UTC");
    const p = applyCheckIn(paid, MON, "UTC");
    expect(p.reward?.points).toBe((f.reward?.points ?? 0) * 2);
    expect(paid.spins).toBe(1);
    expect(p.reward?.passSpin).toBe(true);
    applyCheckIn(paid, MON + DAY, "UTC");
    expect(paid.spins).toBe(1); // same week: no second pass spin
    applyCheckIn(paid, MON + 7 * DAY, "UTC");
    expect(paid.spins).toBeGreaterThanOrEqual(2); // next week
  });

  it("gives nothing extra once the pass has run out", () => {
    const a = { ...emptyAstro(), passUntil: MON - 1 };
    applyCheckIn(a, MON, "UTC");
    expect(a.spins).toBe(0);
    expect(a.points).toBe(checkInPoints(1));
  });

  it("lets pass holders wear the pass looks, which never come from the wheel", () => {
    const a = { ...emptyAstro(), passUntil: MON + DAY };
    expect(() => applyEquip({ ...emptyAstro() }, "frame", "frame-astro", MON)).toThrow();
    applyEquip(a, "frame", "frame-astro", MON);
    expect(astroView(a, MON, "UTC").card?.frame).toEqual(PASS_LOOKS[0]!.colors);
    expect(astroView(a, MON, "UTC").card?.astro).toBe(true);
    expect(astroView(a, MON, "UTC").owned).toContain("frame-astro");
    // Pass over: the look stays equipped but stops showing, and the badge goes.
    const later = astroView(cleanAstro(a), MON + 2 * DAY, "UTC");
    expect(later.card).toBeNull();
    expect(later.owned).not.toContain("frame-astro");
    expect(LOOKS.some((l) => l.pass)).toBe(false);
    for (let i = 0; i < 40; i++) {
      const b = { ...emptyAstro(), spins: 1 };
      applySpin(b, MON, () => 3);
      expect(b.owned.every((id) => !id.includes("astro"))).toBe(true);
    }
  });
});

describe("Astro test tools", () => {
  it("only lets staff and listed testers in", async () => {
    const { isAstroTester } = await import("../src/astro");
    const env = { STAFF_USER_IDS: "111", KOBA_TESTERS: "k123, Koba" };
    expect(isAstroTester({ id: "111" }, env)).toBe(true);
    expect(isAstroTester({ id: "k123" }, env)).toBe(true);
    expect(isAstroTester({ id: "999", username: "koba" }, env)).toBe(true);
    expect(isAstroTester({ id: "999", username: "other" }, env)).toBe(false);
  });

  it("adds spins, jumps the streak and lets today be claimed again", async () => {
    const { applyTest } = await import("../src/astro");
    const a = emptyAstro();
    applyTest(a, "spins", { amount: 5 }, T0);
    expect(a.spins).toBe(5);
    applyTest(a, "streak", { days: 6, tz: "UTC" }, T0);
    expect(applyCheckIn(a, T0, "UTC").counted).toBe(true);
    expect(a.streak?.current).toBe(7);
    applyTest(a, "recheckin", {}, T0);
    expect(applyCheckIn(a, T0 + 1000, "UTC").counted).toBe(true);
    applyTest(a, "unlock-looks", {}, T0);
    expect(a.owned).toHaveLength(LOOKS.length);
    applyTest(a, "reset-rewards", {}, T0);
    expect(a.points).toBe(0);
    expect(a.streak).not.toBeNull();
  });
});

describe("KOBA Astro animated looks (Nitro-style)", () => {
  it("has avatar decorations and card effects, with two pass-only animated looks", () => {
    expect(LOOKS.filter((l) => l.kind === "decoration").length).toBeGreaterThanOrEqual(8);
    expect(LOOKS.filter((l) => l.kind === "effect").length).toBeGreaterThanOrEqual(3);
    expect(PASS_LOOKS.filter((l) => l.kind === "decoration" || l.kind === "effect").map((l) => l.id)).toEqual(["deco-astro", "fx-comets"]);
  });

  it("never gives streak or jackpot looks from the look pocket", () => {
    expect(WHEEL_LOOKS.some((l) => l.streak || l.jackpot)).toBe(false);
    const a = emptyAstro();
    a.spins = WHEEL_LOOKS.length + 1;
    const lookPocket = WHEEL.findIndex((p) => p.prize.type === "look");
    for (let i = 0; i < WHEEL_LOOKS.length; i++) applySpin(a, T0, () => lookPocket, () => 0);
    expect(a.owned.sort()).toEqual(WHEEL_LOOKS.map((l) => l.id).sort());
    expect(applySpin(a, T0, () => lookPocket).won.type).toBe("points");
  });

  it("unlocks the jackpot confetti on the 250-point pocket, once", () => {
    const a = emptyAstro();
    a.spins = 2;
    const jackpot = WHEEL.findIndex((p) => p.prize.type === "points" && p.prize.amount === 250);
    expect(applySpin(a, T0, () => jackpot).won.look?.id).toBe("fx-confetti");
    expect(applySpin(a, T0, () => jackpot).won.look).toBeUndefined();
    expect(a.owned).toEqual(["fx-confetti"]);
    expect(a.points).toBe(500);
  });

  it("unlocks streak looks when the streak reaches their day, and keeps them", () => {
    const a = emptyAstro();
    applyTest(a, "streak", { days: 6 }, T0);
    const r = applyCheckIn(a, T0, "UTC");
    expect(r.reward?.unlocked.map((l) => l.id)).toEqual(["fx-stars"]);
    expect(() => applyEquip(a, "name", "name-fire")).toThrow(/14-day/);
    applyEquip(a, "effect", "fx-stars");
    expect(astroView(a, T0).card).toMatchObject({ effect: LOOKS.find((l) => l.id === "fx-stars")!.colors, fx: { effect: "stars" } });
  });

  it("sends fx and every name colour for animated looks, and plain colours stay as before", () => {
    const a = emptyAstro();
    a.owned = ["name-rainbow", "ring-spin", "deco-forge", "frame-gold"];
    applyEquip(a, "name", "name-rainbow");
    applyEquip(a, "ring", "ring-spin");
    applyEquip(a, "decoration", "deco-forge");
    applyEquip(a, "frame", "frame-gold");
    const card = astroView(a, T0).card!;
    expect(card.name).toBe("#ff5a4e");
    expect(card.nameColors).toHaveLength(5);
    expect(card.fx).toEqual({ name: "rainbow", ring: "spin", decoration: "flame" });
    expect(card.frame).toEqual(["#fff3a6", "#ffc531", "#e98b00"]);
  });

  it("groups every bundle look under a known set, each with a decoration and an effect", () => {
    const ids = new Set(LOOK_SETS.map((x) => x.id));
    for (const l of [...LOOKS, ...PASS_LOOKS]) if (l.set) expect(ids.has(l.set)).toBe(true);
    for (const set of LOOK_SETS) {
      const looks = [...LOOKS, ...PASS_LOOKS].filter((l) => l.set === set.id);
      expect(looks.some((l) => l.kind === "decoration")).toBe(true);
      expect(looks.some((l) => l.kind === "effect")).toBe(true);
    }
  });

  it("only shows the Astro halo while the pass is on", () => {
    const a = emptyAstro();
    expect(() => applyEquip(a, "decoration", "deco-astro", T0)).toThrow(/Astro pass/);
    a.passUntil = T0 + DAY;
    applyEquip(a, "decoration", "deco-astro", T0);
    expect(astroView(a, T0).card?.fx?.decoration).toBe("halo");
    expect(astroView(a, T0 + 2 * DAY).card?.decoration).toBeUndefined();
  });
});

describe("creator cosmetics on the Astro card", () => {
  it("wears only bought creator looks, swaps with KOBA looks of the same kind, and sends picture URLs", async () => {
    const { applyEquipCreator } = await import("../src/astro");
    const a = emptyAstro();
    expect(() => applyEquipCreator(a, "decoration", "c1")).toThrow(/Buy this look/);
    a.creator = ["c1"];
    a.owned = ["deco-forge"];
    applyEquipCreator(a, "decoration", "c1");
    expect(astroView(a, T0).card?.decorationImage).toMatch(/\/api\/cosmetics\/c1\/image$/);
    applyEquip(a, "decoration", "deco-forge");
    expect(a.creatorWorn.decoration).toBeUndefined();
    applyEquipCreator(a, "decoration", "c1");
    expect(a.equipped.decoration).toBeUndefined();
    expect(() => applyEquipCreator(a, "ring", "c1")).toThrow(/Pick a look/);
  });

  it("keeps bought creator looks through cleaning and drops worn ones that aren't owned", () => {
    const a = cleanAstro({ creator: ["c1", "c1", 5 as never], creatorWorn: { decoration: "c1", background: "nope" } });
    expect(a.creator).toEqual(["c1"]);
    expect(a.creatorWorn).toEqual({ decoration: "c1" });
  });
});
