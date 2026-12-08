import { describe, expect, it } from "vitest";
import { MAP_PRESETS, discoverFeed, presetGen, seedMask, shapeScore } from "../src/map-tools";
import { generateMap, watermarkSpot } from "../src/map-render";
import { GEN_PARAMS } from "../src/tools";

describe("KOBA Maps tools", () => {
  it("presets only use real world settings", () => {
    const keys = new Set(GEN_PARAMS.map((p) => p.key));
    for (const p of MAP_PRESETS) for (const k of Object.keys(p.params ?? {})) expect(keys.has(k), k).toBe(true);
    expect(presetGen("snow").params["biome.percentage_artic"]).toBe(0.7);
  });
  it("Discover is the same for everyone and filters by size", () => {
    const a = discoverFeed(1_800_000_000_000, 10);
    expect(a).toEqual(discoverFeed(1_800_000_000_000, 10));
    expect(new Set(a.map((m) => m.seed)).size).toBe(10);
    expect(discoverFeed(1_800_000_000_000, 5, 3500).every((m) => m.size === 3500)).toBe(true);
  });
  it("scores a seed's own shape highest", () => {
    const a = seedMask(12345, 3500, 24);
    expect(shapeScore(a, a)).toBe(1);
    expect(shapeScore(a, seedMask(999, 3500, 24))).toBeLessThan(1);
  });
  it("puts the watermark where there is no land when it can", () => {
    const m = generateMap({ seed: 42, size: 3500, px: 128 });
    const w = watermarkSpot(m, 24, 8);
    expect(w.x).toBeGreaterThanOrEqual(0);
    expect(w.y + w.h).toBeLessThanOrEqual(128);
    expect(w.overLand).toBe(false);
  });
});
