import { describe, expect, it } from "vitest";
import { FLAT_NOISE, NOISE_PARAMS, buildParser, checkGen, defaultGen, genCommands, isSeed, randomSeed, runParser } from "../src/tools";

describe("world generation commands", () => {
  it("defaults are valid and produce no lines", () => {
    const v = defaultGen();
    expect(checkGen(v)).toEqual([]);
    expect(genCommands(v)).toEqual([]);
    expect(genCommands(v, true).length).toBeGreaterThan(30);
  });
  it("writes only changed settings, in the documented form", () => {
    const v = defaultGen();
    v.params["terrain.elevation_hill"] = 0.8;
    v.params["river.enable_river"] = 0;
    v.oceanLevel = 600;
    expect(genCommands(v)).toEqual(["--terrain.elevation_hill 0.8", "--river.enable_river 0", "env.oceanlevel 600"]);
  });
  it("flat map writes every noise line", () => {
    const v = defaultGen();
    for (const x of NOISE_PARAMS) v.noise[x.key] = { ...FLAT_NOISE };
    const lines = genCommands(v);
    expect(lines).toHaveLength(10);
    expect(lines[0]).toBe("--terrain.noise_base_shape oct=1,freq=0,amp=0,offset=0");
  });
  it("biome shares must add up to 1", () => {
    const v = defaultGen();
    v.params["biome.percentage_arid"] = 0.6;
    expect(checkGen(v)[0]).toMatch(/add up to 1/);
  });
});

describe("seeds", () => {
  it("stay in range", () => {
    expect(randomSeed(() => 0)).toBe(1);
    expect(randomSeed(() => 0.999999999)).toBeLessThanOrEqual(2147483647);
    expect(isSeed("12345")).toBe(true);
    expect(isSeed("-1")).toBe(false);
    expect(isSeed("99999999999")).toBe(false);
  });
});

describe("parser generator", () => {
  const sample = "[KILL] PlayerOne killed BadGuy 42";
  it("builds a working pattern with named fields", () => {
    const { pattern, error } = buildParser(sample, [
      { start: 7, end: 16, name: "killer", kind: "name" },
      { start: 24, end: 30, name: "victim", kind: "name" },
    ]);
    expect(error).toBeUndefined();
    const [a, b] = runParser(pattern, ["[KILL] Some Guy killed Other 7", "nope"]);
    expect(a).toEqual({ killer: "Some Guy", victim: "Other" });
    expect(b).toBeNull();
  });
  it("rejects overlaps and bad names", () => {
    expect(buildParser(sample, [{ start: 0, end: 5, name: "1x", kind: "word" }]).error).toBeTruthy();
    expect(
      buildParser(sample, [
        { start: 0, end: 5, name: "a", kind: "word" },
        { start: 3, end: 8, name: "b", kind: "word" },
      ]).error,
    ).toBeTruthy();
  });
});
