import { describe, expect, it } from "vitest";
import {
  Crash, Defuse, LOOT_BOXES, Mines, Minefield, Scratch, Tower, crashAt, defuseMultiplier, drawCrashPoint, lootBoxReturn,
  minefieldMultiplier, minesMultiplier, rangeReturnRate, RANGE_GUNS, scratchReturnRate, ticketReturnRate, towerMultiplier, TOWER_SURVIVAL,
  itemSpinPool, ITEM_TIERS, type LootBoxId, type RangeGun,
} from "../src/arcade";
import { heistChance, heistMultiplier, HEIST_TARGETS, TRIVIA, type HeistTarget } from "../src/group-games";

const near = (x: number, lo = 0.95, hi = 0.985 + 1e-9) => expect(x >= lo && x <= hi, `return ${x}`).toBe(true);

describe("odds: every new game gives back 95% to 98.5% before the owner's edge", () => {
  it("range, every gun", () => (Object.keys(RANGE_GUNS) as RangeGun[]).forEach((g) => near(rangeReturnRate(g))));
  it("loot boxes, every crate", () => (Object.keys(LOOT_BOXES) as LootBoxId[]).forEach((b) => near(lootBoxReturn(b))));
  it("lucky ticket", () => near(ticketReturnRate()));
  it("scratch card", () => near(scratchReturnRate()));
  it("mines: cashing out after k tiles", () => {
    for (const m of [3, 5, 10]) for (let k = 1; k <= 20 - m; k++) {
      let p = 1;
      for (let i = 0; i < k; i++) p *= (20 - m - i) / (20 - i);
      const mult = minesMultiplier(k, m);
      if (mult < 100) near(p * mult, 0.9, 0.98 + 1e-9);
      else expect(p * mult).toBeLessThanOrEqual(0.98 + 1e-9);
    }
  });
  it("minefield, defuse, tower: cashing out at any step", () => {
    for (let k = 1; k <= 8; k++) near((3 / 4) ** k * minefieldMultiplier(k), 0.95, 0.98 + 1e-9);
    for (let k = 1; k <= 5; k++) near(((6 - k) / 6) * defuseMultiplier(k), 0.95, 0.98 + 1e-9);
    let p = 1;
    for (let k = 1; k <= TOWER_SURVIVAL.length; k++) {
      p *= TOWER_SURVIVAL[k - 1]!;
      near(p * towerMultiplier(k), 0.95, 0.98 + 1e-9);
    }
  });
  it("crash: any cash-out target gives back about 98%", () => {
    const N = 200_000;
    const points = Array.from({ length: N }, () => drawCrashPoint());
    for (const target of [1.5, 2, 5, 10]) near((points.filter((p) => p > target).length / N) * target, 0.94, 1.0);
  });
  it("heist: every target and crew size", () => {
    for (const t of Object.keys(HEIST_TARGETS) as HeistTarget[]) for (let n = 2; n <= 12; n++) near(heistChance(t, n) * heistMultiplier(t, n));
  });
});

describe("game moves", () => {
  it("scratch ends on the third find and pays by how soon", () => {
    let s = { targets: [0, 1, 2], revealed: [] as number[], found: 0 };
    s = Scratch.move(s, { cell: 0 }).state;
    s = Scratch.move(s, { cell: 5 }).state;
    s = Scratch.move(s, { cell: 1 }).state;
    expect(Scratch.move(s, { cell: 2 }).done).toBe(7);
    expect(() => Scratch.move(s, { cell: 0 })).toThrow();
  });
  it("mines: a mine loses, cash out pays the current multiplier", () => {
    const s = { mines: [0, 1, 2], count: 3, revealed: [] as number[], hit: null };
    expect(Mines.move(s, { cell: 1 }).done).toBe(0);
    const one = Mines.move(s, { cell: 5 }).state;
    expect(Mines.move(one, { cashout: true }).done).toBe(minesMultiplier(1, 3));
    expect(() => Mines.move(s, { cashout: true })).toThrow();
  });
  it("minefield, defuse: traps and the live wire lose", () => {
    expect(Minefield.move({ traps: [2, 0, 0, 0, 0, 0, 0, 0], path: [], hit: null }, { lane: 2 }).done).toBe(0);
    expect(Defuse.move({ live: 3, cut: [], boom: false }, { wire: 3 }).done).toBe(0);
    const left = Defuse.idle({ live: 3, cut: [0, 1], boom: false }, 0);
    expect(left.done).toBe(defuseMultiplier(2));
  });
  it("tower idle cashes out where you stand", () => expect(Tower.idle({ floor: 2, fell: false }, 0).done).toBe(towerMultiplier(2)));
  it("crash: cash out before the point pays, after it loses, auto cash out wins at its target", () => {
    const start = 1_000_000;
    const s = { startedAt: start, point: 3, auto: null };
    expect(Crash.move(s, { cashout: true, at: start + 1000 }).done).toBe(crashAt(1000));
    expect(Crash.move(s, { cashout: true, at: start + 10_000 }).done).toBe(0);
    expect(Crash.idle({ ...s, auto: 2 }, start).done).toBe(2);
    expect(Crash.idle({ ...s, auto: 4 }, start).done).toBe(0);
  });
});

describe("content", () => {
  it("item spin keeps explosives and tier 3 guns out unless switched on", () => {
    expect(itemSpinPool({ explosives: false, tier3: false }).some((x) => x.shortname === "rifle.ak" || x.shortname === "explosive.timed")).toBe(false);
    expect(itemSpinPool({ explosives: true, tier3: true }).some((x) => x.shortname === "rifle.ak")).toBe(true);
    for (const t of ITEM_TIERS) expect(itemSpinPool({ explosives: false, tier3: false }).some((x) => x.tier === t.id)).toBe(true);
  });
  it("trivia answers are never also listed as wrong", () => {
    for (const t of TRIVIA) expect(new Set([t.a, ...t.wrong]).size).toBe(4);
  });
});
