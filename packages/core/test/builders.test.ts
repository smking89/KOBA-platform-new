import { describe, expect, it } from "vitest";
import { MAX_SPOTS, buildShape, cleanSignText } from "../src/node-shapes";
import { assignKinds, groupCommands, shapeOptions } from "../src/builders";

const O = { x: 100, y: 10, z: -50 };
let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe("node shapes", () => {
  it("builds a solid pyramid layer by layer", () => {
    const p = buildShape(O, { shape: "pyramid", size: 3, gap: 2 });
    expect(p.length).toBe(25 + 9 + 1);
    expect(p.at(-1)).toEqual({ x: 100, y: 10 + 2 * 1.6, z: -50 });
  });
  it("spiral keeps only the outline", () => {
    expect(buildShape(O, { shape: "spiral", size: 3 }).length).toBe(16 + 8 + 1);
  });
  it("bridges two spots", () => {
    const p = buildShape(O, { shape: "bridge", to: { x: 110, y: 10, z: -50 }, gap: 2.5 });
    expect(p.length).toBe(5);
    expect(p[0]).toEqual(O);
    expect(p.at(-1)).toEqual({ x: 110, y: 10, z: -50 });
  });
  it("leaves a door in the house and gates in the arena", () => {
    const h = buildShape({ x: 0, y: 0, z: 0 }, { shape: "house", width: 7, depth: 6, size: 1, gap: 2 });
    expect(h.some((p) => p.x === 0 && p.z === -5 && p.y === 0)).toBe(false);
    expect(buildShape({ x: 0, y: 0, z: 0 }, { shape: "arena", radius: 30, size: 3 }).length).toBeGreaterThan(150);
  });
  it("writes text and rotates", () => {
    expect(cleanSignText("koba rce|wipe @ friday\nthird")).toEqual(["KOBA RCE", "WIPE  FRIDAY"]);
    const s = buildShape({ x: 0, y: 0, z: 0 }, { shape: "sign", text: "I" });
    expect(s.length).toBe(15);
    const r = buildShape({ x: 0, y: 0, z: 0 }, { shape: "sign", text: "I", rotation: 90 });
    expect(r.every((p) => Math.abs(p.x) < 1e-9)).toBe(true);
  });
  it("caps the size", () => {
    expect(buildShape(O, { shape: "arena", radius: 80, size: 5, gap: 1 }).length).toBeLessThanOrEqual(MAX_SPOTS);
    expect(buildShape(O, { shape: "scatter", count: 50, radius: 100, rand }).length).toBe(50);
  });
});

describe("builds", () => {
  it("checks what each shape needs", () => {
    expect(() => shapeOptions({ shape: "bridge" })).toThrow(/far end/);
    expect(() => shapeOptions({ shape: "sign", text: "@@" })).toThrow(/text/);
    expect(() => shapeOptions({ shape: "cube" })).toThrow(/shape/);
  });
  it("mixes node kinds", () => {
    const s = assignKinds(buildShape(O, { shape: "pyramid", size: 4 }), ["stone", "sulfur"], rand);
    expect(new Set(s.map((x) => x.e))).toEqual(new Set(["stone-ore", "sulfur-ore"]));
  });
  it("spawns a group then says the broadcast", () => {
    expect(groupCommands({ entries: [{ entity: "crate_elite", x: 1, y: 2, z: 3 }], broadcast: "Crates are up!" })).toEqual(["spawn crate_elite 1,2,3", 'global.say "Crates are up!"'].map((c, i) => (i === 1 ? expect.stringContaining("Crates are up!") : c)));
  });
});
