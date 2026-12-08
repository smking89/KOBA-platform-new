import { describe, expect, it } from "vitest";
import { buildFromPrompt } from "../src/map-builder";
import { checkGen, genCommands } from "../src/tools";

const shares = (p: Record<string, number>) => ["arid", "temperate", "tundra", "artic"].map((b) => p[`biome.percentage_${b}`]!);

describe("map builder", () => {
  it("makes a big snowy island with rivers and mountains", () => {
    const b = buildFromPrompt("Big snowy island with lots of rivers and mountains, 4k");
    expect(checkGen(b.gen)).toEqual([]);
    const [arid, , , snow] = shares(b.gen.params);
    expect(snow).toBeGreaterThan(0.6);
    expect(arid).toBeLessThan(0.15);
    expect(b.gen.params["terrain.elevation_mountain"]).toBeGreaterThan(1);
    expect(b.gen.params["river.enable_river"]).toBe(1);
    expect(b.size).toBe(4000);
    expect(b.understood).toContain("Bigger landmass");
    expect(genCommands(b.gen).some((l) => l.startsWith("--biome.percentage_artic"))).toBe(true);
  });

  it("reads no roads, flat, desert", () => {
    const b = buildFromPrompt("Flat desert for PvP, no roads, no rivers");
    expect(checkGen(b.gen)).toEqual([]);
    expect(b.gen.params["road.enable_road"]).toBe(0);
    expect(b.gen.params["river.enable_river"]).toBe(0);
    expect(b.gen.params["terrain.elevation_hill"]).toBe(0.15);
    expect(shares(b.gen.params)[0]).toBeGreaterThan(0.6);
  });

  it("drops a banned biome and keeps shares summing to 1", () => {
    for (const p of ["no snow", "mostly green with some tundra, no desert", "even biomes", "snow desert forest tundra", "tundra and snow archipelago flooded coast"]) {
      const b = buildFromPrompt(p);
      expect(checkGen(b.gen), p).toEqual([]);
    }
    expect(shares(buildFromPrompt("no snow").gen.params)[3]).toBe(0);
    expect(shares(buildFromPrompt("mostly green with some tundra, no desert").gen.params)[0]).toBe(0);
  });

  it("explains when nothing matched", () => {
    const b = buildFromPrompt("hello");
    expect(genCommands(b.gen)).toEqual([]);
    expect(b.understood[0]).toMatch(/Nothing to change/);
  });
});
