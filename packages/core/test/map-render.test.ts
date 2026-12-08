import { describe, expect, it } from "vitest";
import { defaultGen, FLAT_NOISE, NOISE_PARAMS } from "../src/tools";
import { generateMap, gridCells, paintMap } from "../src/map-render";
import { gridRef } from "../src/maps";

describe("map renderer", () => {
  it("is deterministic per seed and differs between seeds", () => {
    const a = generateMap({ seed: 123, size: 3500, px: 64 });
    const b = generateMap({ seed: 123, size: 3500, px: 64 });
    const c = generateMap({ seed: 124, size: 3500, px: 64 });
    expect(Array.from(a.height)).toEqual(Array.from(b.height));
    expect(Array.from(a.height)).not.toEqual(Array.from(c.height));
  });
  it("makes an island: sea at the edges, some land", () => {
    const m = generateMap({ seed: 42, size: 3500, px: 64 });
    expect(m.height[0]).toBeLessThan(0);
    expect(m.landShare).toBeGreaterThan(0.1);
    expect(m.landShare).toBeLessThan(0.95);
  });
  it("settings change the map", () => {
    const g = defaultGen();
    g.oceanLevel = 600;
    expect(generateMap({ seed: 42, size: 2000, px: 32, gen: g }).landShare).toBe(1);
    const flat = defaultGen();
    for (const n of NOISE_PARAMS) flat.noise[n.key] = { ...FLAT_NOISE };
    expect(generateMap({ seed: 42, size: 2000, px: 32, gen: flat }).height).not.toEqual(generateMap({ seed: 42, size: 2000, px: 32 }).height);
  });
  it("paints every style", () => {
    const m = generateMap({ seed: 7, size: 1000, px: 16 });
    for (const s of ["ingame", "height", "biome", "topo"] as const) expect(paintMap(m, s).length).toBe(16 * 16 * 4);
  });
  it("names grid squares like the game", () => {
    expect(gridCells(3500)).toBe(23);
    expect(gridRef(-1749, 1749, 3500)).toBe("A0");
  });
});
