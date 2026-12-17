import { describe, expect, it } from "vitest";
import { DEFAULT_COMBAT, combatCovers, combatFromKill, combatSeconds } from "../src/combat";

describe("combat lock", () => {
  it("each switch covers its own feature", () => {
    expect(combatCovers(DEFAULT_COMBAT, "teleports")).toBe(true);
    expect(combatCovers({ ...DEFAULT_COMBAT, combatRides: false }, "rides")).toBe(false);
    expect(combatCovers({ ...DEFAULT_COMBAT, combatKits: false }, "kits")).toBe(false);
    expect(combatCovers({ ...DEFAULT_COMBAT, combatOn: false }, "teleports")).toBe(false);
  });
  it("only PvP kills between two players lock anyone", async () => {
    expect(await combatFromKill("s", { killer: "A", victim: "B", pve: true })).toEqual([]);
    expect(await combatFromKill("s", { killer: "A", victim: "a", pve: false })).toEqual([]);
    expect(await combatFromKill("s", { killer: "bear", victim: "B", pve: false, killerKind: "npc", victimKind: "player" })).toEqual([]);
  });
  it("shows whole seconds, at least 1", () => {
    expect(combatSeconds(200)).toBe("1s");
    expect(combatSeconds(44_100)).toBe("45s");
  });
});
