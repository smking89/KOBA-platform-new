import { describe, expect, it } from "vitest";
import { applyCommands, controlBans, controlModifiers, controlSettings, maskAddresses, resetCommands } from "../src/server-controls";
import { CONTROL_SETTINGS, QUICK_ACTIONS } from "../src/server-control-commands";

const base = { settings: {}, modifiers: [], bans: [], banPresets: [], applied: {} };

describe("server controls", () => {
  it("keeps only known settings, inside the game's limits", () => {
    expect(controlSettings({ "server.d11gatherscale": "5", "time.daylength": 30, "server.radiation": "0", "env.progresstime": "", bogus: 3 })).toEqual({
      "server.d11gatherscale": 3,
      "time.daylength": 30,
      "server.radiation": 0,
    });
  });

  it("cleans modifiers and bans", () => {
    expect(controlModifiers([{ item: "Sulfur.Ore", type: "gather", value: 9 }, { item: "sulfur.ore", type: "gather", value: 2 }, { item: "bad name", type: "gather", value: 1 }])).toEqual([
      { item: "sulfur.ore", type: "gather", value: 3 },
    ]);
    expect(controlBans([{ item: "rifle.ak", options: ["NoCrafting", "All"] }, { item: "x", options: [] }])).toEqual([{ item: "rifle.ak", options: ["All"] }]);
  });

  it("builds apply commands and undoes what was removed", () => {
    const cmds = applyCommands({
      ...base,
      settings: { "server.d11gatherscale": 2 },
      modifiers: [{ item: "sulfur.ore", type: "gather", value: 3 }],
      bans: [{ item: "rifle.ak", options: ["NoBlueprintSpawn", "NoCrafting"] }],
      banPresets: ["Tier3"],
      applied: { modifiers: [{ item: "metal.ore", type: "gather", value: 2 }], bans: [{ item: "rocket.launcher", options: ["All"] }], banPresets: ["Tier2"] },
    });
    expect(cmds).toEqual([
      "server.d11gatherscale 2",
      'modifiers.clearmodifier "metal.ore" "gather"',
      'modifiers.setmodifier "sulfur.ore" gather "3"',
      'unbanitem "rocket.launcher"',
      'banitem "rifle.ak" "NoCrafting NoBlueprintSpawn"',
      'disablebanitemcfg "Tier2"',
      'enablebanitemcfg "Tier3"',
    ]);
  });

  it("reset sends defaults for what KOBA set", () => {
    expect(resetCommands({ ...base, settings: { "time.nightlength": 2 }, bans: [{ item: "rifle.ak", options: ["All"] }] })).toEqual(["time.nightlength 10", 'unbanitem "rifle.ak"']);
  });

  it("masks IP addresses in console replies", () => {
    expect(maskAddresses("Server 192.168.0.57:28016 up 3h")).toBe("Server •.•.•.• up 3h");
  });

  it("every setting default is inside its range and quick actions have commands", () => {
    for (const s of CONTROL_SETTINGS) expect(s.def >= s.min && s.def <= s.max, s.id).toBe(true);
    for (const a of QUICK_ACTIONS) expect(a.commands.length, a.id).toBeGreaterThan(0);
  });
});
