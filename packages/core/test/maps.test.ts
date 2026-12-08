import { describe, expect, it } from "vitest";
import { clampCalibration, gridColumn, gridRef, worldToMap } from "../src/maps";
import { parseKillLine } from "../src/killfeed-template";

describe("maps", () => {
  it("places world positions on the picture", () => {
    const c = { worldSize: 3000, border: 0.1 };
    expect(worldToMap(0, 0, c)).toEqual({ u: 0.5, v: 0.5 });
    expect(worldToMap(-1500, 1500, c)).toEqual({ u: 0.1, v: 0.1 });
    expect(worldToMap(1500, -1500, c)).toEqual({ u: 0.9, v: 0.9 });
  });
  it("names grid squares like the game", () => {
    expect([gridColumn(0), gridColumn(25), gridColumn(26), gridColumn(27)]).toEqual(["A", "Z", "AA", "AB"]);
    expect(gridRef(-1500, 1500, 3000)).toBe("A0");
    expect(gridRef(0, 0, 3000)).toBe("K10");
  });
  it("keeps calibration in range", () => {
    expect(clampCalibration(99999, -1)).toEqual({ worldSize: 6000, border: 0 });
    expect(clampCalibration(Number.NaN, 0.5)).toEqual({ worldSize: 3500, border: 0.3 });
  });
  it("reads kill positions", () => {
    expect(parseKillLine("Alice was killed by Bob using AssaultRifle at (120.4, 3.0, -890.2)")?.pos).toEqual({ x: 120.4, z: -890.2 });
    expect(parseKillLine("Alice was killed by Bob")?.pos).toBeNull();
  });
});
