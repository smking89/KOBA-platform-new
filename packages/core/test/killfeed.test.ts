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
    });
  });
  it("reads killer-first lines and NPCs", () => {
    expect(parseKillLine("Scientist killed Kova_US with rifle.ak")).toMatchObject({ killer: "Scientist", victim: "Kova_US", weapon: "ak", pve: true });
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
