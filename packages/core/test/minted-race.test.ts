import { describe, expect, it } from "vitest";
import { mintedTally } from "../src/minted";
import { prizesFromText, racePrizes } from "../src/kill-race";

describe("minted vote", () => {
  it("passes at 60% yes, never with no votes", () => {
    expect(mintedTally([]).passed).toBe(false);
    expect(mintedTally([{ yes: true }, { yes: true }, { yes: true }, { yes: false }, { yes: false }]).passed).toBe(true);
    expect(mintedTally([{ yes: true }, { yes: false }]).passed).toBe(false);
    expect(mintedTally([{ yes: true }, { yes: false }, { yes: true }]).pct).toBe(67);
  });
});

describe("kill race prizes", () => {
  it("reads typed prizes and drops bad ones", () => {
    expect(prizesFromText("5000, 2500 1000")).toEqual([5000, 2500, 1000]);
    expect(racePrizes([100, -5, "x", 50])).toEqual([100, 50]);
  });
});
