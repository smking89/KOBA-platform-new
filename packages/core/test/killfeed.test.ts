import { describe, expect, it } from "vitest";
import { checkTemplate, parseKillLine, renderKillTemplate, sampleContext, splitVariants, safeText } from "../src/killfeed-template";

describe("kill lines", () => {
  it("reads victim-first lines with ids, weapon and place", () => {
    expect(parseKillLine("Alice[76561198000000000] was killed by Bob[76561198000000001] using AssaultRifle at (120.4, 3.0, -890.2)")).toEqual({
      killer: "Bob",
      victim: "Alice",
      weapon: "Assault Rifle",
      distance: null,
      pve: false,
      pos: { x: 120.4, z: -890.2 },
      killerKind: "player",
      victimKind: "player",
      weaponRaw: "AssaultRifle",
      weaponKnown: true,
      raw: "Alice[76561198000000000] was killed by Bob[76561198000000001] using AssaultRifle at (120.4, 3.0, -890.2)",
    });
  });
  it("reads killer-first lines and NPCs", () => {
    expect(parseKillLine("Scientist killed Kova_US with rifle.ak")).toMatchObject({ killer: "Scientist", victim: "Kova_US", weapon: "Assault Rifle", pve: true });
    expect(parseKillLine("x was killed by Bob from 84.6m")).toMatchObject({ distance: 85 });
  });
  it("ignores other lines", () => {
    expect(parseKillLine("[CHAT] Bob: gg")).toBeNull();
    expect(parseKillLine("")).toBeNull();
  });
});

describe("templates", () => {
  const ctx = sampleContext();
  const first = () => 0;
  it("fills Helios and KOBA placeholders", () => {
    expect(renderKillTemplate("{KillerPlayerName} killed {VictimPlayerName} from {Distance}", ctx, first)).toBe("Kova_US killed xRaidBoss from 84m");
    expect(renderKillTemplate("[{KillerClanTag}] {KillerKobaScore} {KillerWallet:Scrap} {VictimWallet:koba coins}", ctx, first)).toBe("[NR] 1,512 12,450 900");
  });
  it("handles if blocks, not, nesting and variants", () => {
    const c = { ...ctx, flags: { ...ctx.flags, Bounty: false } };
    expect(renderKillTemplate("a{if:Bounty} b{/if}{if:!Bounty} c{/if}", c, first)).toBe("a c");
    expect(renderKillTemplate("{if:Streak}x{if:Rival}y{/if}{/if}", c, first)).toBe("xy");
    expect(splitVariants("one {if:Rival}r{/if}|two | three")).toEqual(["one {if:Rival}r{/if}", "two", "three"]);
    expect(renderKillTemplate("one|two", c, () => 1)).toBe("two");
  });
  it("leaves unknown placeholders so mistakes show, and the checker names them", () => {
    expect(renderKillTemplate("{Nope}", ctx, first)).toBe("{Nope}");
    expect(checkTemplate("{Nope}")).toMatch(/isn't a placeholder/);
    expect(checkTemplate("{if:Rival}x")).toMatch(/matching/);
    expect(checkTemplate("{if:Weird}x{/if}")).toMatch(/isn't a condition/);
    expect(checkTemplate("{KillerPlayerName} {KillerWallet:Scrap}{if:Stolen} took {Stolen}{/if}")).toBeNull();
  });
  it("keeps player names from formatting or pinging", () => {
    expect(safeText("@everyone **x**")).toBe("@​everyone \\*\\*x\\*\\*");
  });
});

describe("RCE raw names", () => {
  it("shows scientists, traps, animals and falls by name, not by game id", () => {
    expect(parseKillLine("Kova_US was killed by 1449205855")).toMatchObject({ killer: "Scientist", victim: "Kova_US", pve: true, killerKind: "npc", victimKind: "player" });
    expect(parseKillLine("Kova_US was killed by autoturret_deployed (entity)")).toMatchObject({ killer: "Auto Turret", killerKind: "entity", pve: true });
    expect(parseKillLine("Kova_US was killed by bear (bear)")).toMatchObject({ killer: "Bear", killerKind: "npc" });
    expect(parseKillLine("Kova_US was killed by Fall!")).toMatchObject({ killer: "Fall", killerKind: "natural" });
    expect(parseKillLine("Kova_US was killed by patrolhelicopter (entity)")).toMatchObject({ killer: "Patrol Helicopter", killerKind: "npc" });
    expect(parseKillLine("Kova_US was killed by some.new_thing.deployed (entity)")).toMatchObject({ killer: "Some New Thing", killerKind: "entity" });
    expect(parseKillLine("1449205855 was killed by Kova_US")).toMatchObject({ victim: "Scientist", killer: "Kova_US", pve: true });
  });
  it("keeps gamertags that only look like NPC words", () => {
    expect(parseKillLine("WolfGang was killed by xBotx")).toMatchObject({ killer: "xBotx", victim: "WolfGang", pve: false, killerKind: "player" });
  });
});

describe("KOBA killfeed line shapes", async () => {
  const { resolveWeapon } = await import("../src/killfeed-template");
  const { parseJoinLine } = await import("../src/ingame");
  it("reads [Kill] lines: names without ids, weapon from the catalogue, distance", () => {
    expect(parseKillLine("[Kill] PlayerA [2535412345678901] killed PlayerB [2535498765432109] with rifle.ak from 85m")).toMatchObject({
      killer: "PlayerA", victim: "PlayerB", weapon: "Assault Rifle", weaponRaw: "rifle.ak", weaponKnown: true, distance: 85, pve: false,
    });
    expect(parseKillLine("[Kill] PlayerA [12] killed PlayerB [34]")).toMatchObject({ killer: "PlayerA", victim: "PlayerB", weapon: null, distance: null });
    expect(parseKillLine("[Kill] PlayerA [12] killed PlayerB [34] with smg.thompson")).toMatchObject({ weapon: "Thompson", distance: null });
    expect(parseKillLine("[Kill] PlayerA [12] killed 1449205855 [0] with pistol.python from 42m")).toMatchObject({ victim: "Scientist", weapon: "Python Revolver", pve: true, victimKind: "npc" });
  });
  it("never counts a downed player as a kill, and reads deaths with a cause", () => {
    expect(parseKillLine("[Downed] PlayerB [34] was downed by PlayerA [12]")).toBeNull();
    expect(parseKillLine("[Death] PlayerB [34] died (Fall)")).toMatchObject({ victim: "PlayerB", killer: "Fall", killerKind: "natural", pve: true });
    expect(parseKillLine("[Death] PlayerB [34] died (Drowned)")).toMatchObject({ killer: "Drowned" });
  });
  it("names weapons from prefab and display ids, and marks unknown ones", () => {
    expect(resolveWeapon("ak47u.entity")).toEqual({ name: "Assault Rifle", known: true });
    expect(resolveWeapon("AssaultRifle")).toEqual({ name: "Assault Rifle", known: true });
    expect(resolveWeapon("rifle.bolt (entity)")).toEqual({ name: "Bolt Action Rifle", known: true });
    expect(resolveWeapon("Bolt Action Rifle")).toEqual({ name: "Bolt Action Rifle", known: true });
    expect(resolveWeapon("future_gun.entity")).toEqual({ name: "Future Gun", known: false });
  });
  it("reads [Connection] joins without ever keeping the IP", () => {
    expect(parseJoinLine("[Connection] PlayerA [2535412345678901] joined from IP 1.2.3.4")).toBe("PlayerA");
  });
});
