import { describe, expect, it } from "vitest";
import { cleanCustomEvent, entityPosition, mapMonuments, monumentLabel, parseBroadcasters, parseEventLine, parseMonuments } from "../src/live-events";

describe("monuments", () => {
  it("reads several shapes of world.monuments output", () => {
    const out = parseMonuments(
      [
        "Monuments (4):",
        "assets/bundled/prefabs/autospawn/monument/large/launch_site_1.prefab (512.3, 12.0, -840.5)",
        "Airfield: 100, 20, 300",
        "1) harbor_2 -1200.5 5.1 220",
        "power_sub_small_1 (1, 2, 3)",
        "no position here",
      ].join("\n"),
    );
    expect(out.map((m) => m.label)).toEqual(["Launch Site", "Airfield", "Harbor", "Power Sub Small"]);
    expect(out[0]).toMatchObject({ x: 512.3, y: 12, z: -840.5 });
    expect(out[2]).toMatchObject({ x: -1200.5, z: 220 });
    expect(mapMonuments(out).map((m) => m.label)).toEqual(["Launch Site", "Airfield", "Harbor"]);
  });

  it("names unknown monuments from their prefab", () => {
    expect(monumentLabel("assets/x/monument/medium/nuclear_missile_silo.prefab")).toBe("Missile Silo");
    expect(monumentLabel("some_new_place_3")).toBe("Some New Place");
  });

  it("keeps one pin per spot", () => {
    const m = (label: string, x: number) => ({ name: label, label, x, y: 0, z: 0 });
    expect(mapMonuments([m("Lighthouse", 0), m("Lighthouse", 50), m("Lighthouse", 900)])).toHaveLength(2);
  });
});

describe("native events", () => {
  it("reads event lines", () => {
    expect(parseEventLine("[EVENT] event_cargoship")).toBe("cargo");
    expect(parseEventLine("[EVENT] Spawning event_helicopter")).toBe("heli");
    expect(parseEventLine("[event] event_cargoheli started")).toBe("chinook");
    expect(parseEventLine("[EVENT] event_airdrop")).toBe("airdrop");
    expect(parseEventLine("[EVENT] event_xmas")).toBe("xmas");
    expect(parseEventLine("xKOBAx was killed by Bob")).toBeNull();
  });

  it("reads radio broadcasters for oil rigs", () => {
    const b = parseBroadcasters("[4765 MHz] Position: (-1200.1, 30.5, 800.2), Range: 200\n[4768 MHz] Position: (10, 1, -20), Range: 200");
    expect(b).toEqual([
      { frequency: 4765, x: -1200.1, y: 30.5, z: 800.2 },
      { frequency: 4768, x: 10, y: 1, z: -20 },
    ]);
  });

  it("finds a position in find_entity output", () => {
    expect(entityPosition("servergibs_bradley [123] at (100.5, 3, -50)")).toEqual({ x: 100.5, z: -50 });
    expect(entityPosition("Found 0")).toBeNull();
  });
});

describe("custom events", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  it("cleans the owner's input", () => {
    const e = cleanCustomEvent({ title: "  King <b>of</b>   the Hill  ", x: "100", z: "-200", minutes: "45", announce: "on" }, 3500, now);
    expect(e).toMatchObject({ title: "King bof/b the Hill", x: 100, z: -200, minutes: 45, announce: true });
    expect(e.startsAt).toEqual(now);
    expect(cleanCustomEvent({ title: "Far", x: "99999", z: "0" }, 3500, now).x).toBeNull();
    expect(() => cleanCustomEvent({ title: "" }, 3500, now)).toThrow(/name/);
    expect(() => cleanCustomEvent({ title: "x", minutes: 2 }, 3500, now)).toThrow(/5 minutes/);
    expect(() => cleanCustomEvent({ title: "x", startsAt: "2027-06-01T00:00:00Z" }, 3500, now)).toThrow(/30 days/);
  });
});
