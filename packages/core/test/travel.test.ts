import { describe, expect, it } from "vitest";
import { EMOTES, parsePrintPos, parseQuickChat, spawnCommand, teleportCommand } from "../src/emotes";
import { bindCommands, monumentAt, timeLeft } from "../src/travel";

describe("quick chat", () => {
  it("reads quick-chat lines and ignores typed chat", () => {
    expect(parseQuickChat("[CHAT LOCAL] Big Bob : d11_quick_chat_orders_slot_4")).toEqual({ channel: "LOCAL", player: "Big Bob", emote: "d11_quick_chat_orders_slot_4" });
    expect(parseQuickChat("[CHAT TEAM] x-KOBA_x : d11_quick_chat_i_need_phrase_format wood")?.emote).toBe("d11_quick_chat_i_need_phrase_format wood");
    expect(parseQuickChat("[CHAT SERVER] Bob : hello there")).toBeNull();
    expect(parseQuickChat("[CHAT SERVER] Bob : d11_quick_chat_made_up_slot_9")).toBeNull();
  });
  it("has 72 unique emotes", () => {
    expect(new Set(EMOTES.map((e) => e.id)).size).toBe(72);
  });
});

describe("console commands", () => {
  it("reads printpos answers", () => {
    expect(parsePrintPos("(1023.51, 14.20, -332.07)")).toEqual({ x: 1023.51, y: 14.2, z: -332.07 });
    expect(parsePrintPos("no player")).toBeNull();
  });
  it("writes teleport and spawn commands", () => {
    expect(teleportCommand('Bo"b', { x: 1.234, y: 2, z: -3 })).toBe('teleportpos "1.23,2,-3" "Bob"');
    expect(spawnCommand("minicopter.entity", { x: 1, y: 2, z: 3 })).toBe("spawn minicopter.entity 1,2,3");
    expect(() => spawnCommand("x; quit", { x: 0, y: 0, z: 0 })).toThrow();
  });
});

describe("binds", () => {
  const base = { kitName: null, items: null, entity: null, offsetX: 0, offsetY: 0, offsetZ: 0, commands: [] as string[] };
  it("builds each action", () => {
    expect(bindCommands({ ...base, action: "kit", kitName: "starter" }, "Bob", null)).toEqual(['kit givetoplayer "starter" "Bob"']);
    expect(bindCommands({ ...base, action: "items", items: [{ shortname: "wood", quantity: 1000 }] }, "Bob", null)).toEqual(['inventory.giveto "Bob" wood 1000']);
    expect(bindCommands({ ...base, action: "spawn", entity: "minicopter.entity", offsetY: 1 }, "Bob", { x: 10, y: 5, z: 3 })).toEqual(["spawn minicopter.entity 10,6,3"]);
    expect(bindCommands({ ...base, action: "command", commands: ['say "{player}" at {x} {z}'] }, 'Bo"b', { x: 1.5, y: 2, z: 3 })).toEqual(['say "Bob" at 1.5 3']);
  });
});

describe("monuments", () => {
  const list = [{ name: "launch_site", label: "Launch Site", x: 0, y: 0, z: 0 }, { name: "gas", label: "Gas Station", x: 500, y: 0, z: 500 }];
  it("finds the monument a spot is in", () => {
    expect(monumentAt(list, { x: 100, z: 0 }, "all")?.label).toBe("Launch Site");
    expect(monumentAt(list, { x: 100, z: 0 }, ["Gas Station"])).toBeNull();
    expect(monumentAt(list, { x: 560, z: 500 }, "all")).toBeNull();
  });
  it("formats time left", () => {
    expect(timeLeft(61_000)).toBe("2m");
    expect(timeLeft(90 * 60_000)).toBe("1h 30m");
  });
});

describe("portalSide", async () => {
  const { portalSide } = await import("../src/portals");
  const p = { entryX: 0, entryY: 0, entryZ: 0, exitX: 100, exitY: 0, exitZ: 0, radius: 5, twoWay: false, kitOnly: false };
  it("finds the entry, and the exit only for two-way portals", () => {
    expect(portalSide(p, { x: 3, y: 0, z: 3 })).toBe("entry");
    expect(portalSide(p, { x: 100, y: 1, z: 0 })).toBe(null);
    expect(portalSide({ ...p, twoWay: true }, { x: 100, y: 1, z: 0 })).toBe("exit");
    expect(portalSide(p, { x: 0, y: 9, z: 0 })).toBe(null);
  });
});

describe("event schedule", async () => {
  const { dueSlot } = await import("../src/events");
  const base = { days: [] as number[], times: ["18:00"], timeZone: "UTC", lastRunAt: null as Date | null };
  it("fires within 5 minutes of a slot, once", () => {
    expect(dueSlot(base, new Date("2026-12-12T18:02:00Z"))).toBe(true);
    expect(dueSlot(base, new Date("2026-12-12T18:06:00Z"))).toBe(false);
    expect(dueSlot({ ...base, lastRunAt: new Date("2026-12-12T18:01:00Z") }, new Date("2026-12-12T18:02:00Z"))).toBe(false);
    expect(dueSlot({ ...base, days: [0] }, new Date("2026-12-12T18:02:00Z"))).toBe(false); // a Saturday
    expect(dueSlot({ ...base, timeZone: "America/New_York", times: ["13:00"] }, new Date("2026-12-12T18:01:00Z"))).toBe(true);
  });
});
