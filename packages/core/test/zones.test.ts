import { describe, expect, it } from "vitest";
import { createZoneCommand, editZoneCommand, nextWindowLabel, openWindow, orpCommands, parseWindows, zoneColour, zorpCommands, zorpWanted } from "../src/zones";

const setting = {
  id: "s", serverId: "v", enabled: true, size: 40, maxPerTeam: 1, maxMembers: 4, delayMinutes: 10, offlineMinutes: 15, requiredLevel: 0, playersCanDelete: true,
  pPvp: false, pNpc: false, pBuildingDamage: false, pBuilding: true, pRadiation: false, pColor: "0,255,0",
  uPvp: true, uNpc: true, uBuildingDamage: true, uBuilding: true, uRadiation: false, uColor: "#FF0000", updatedAt: new Date(),
};

describe("zone commands", () => {
  it("matches the RCE docs' syntax", () => {
    expect(createZoneCommand({ name: "Test", x: 500, y: 35, z: 90, shape: "Box", size: [225, 150, 150], pvp: true, npc: false, radiation: 52, buildingDamage: true, building: false })).toBe(
      'zones.createcustomzone "Test" (500,35,90) 0 Box (225,150,150) 1 0 52 1 0',
    );
    expect(editZoneCommand("Test", "showarea", true)).toBe('zones.editcustomzone "Test" showarea 1');
    expect(editZoneCommand("Test", "entermessage", 'Hi "there"')).toBe('zones.editcustomzone "Test" entermessage "Hi there"');
    expect(zoneColour("#FF00ff")).toBe("(255,0,255)");
    expect(zoneColour("0,300,x")).toBe("(0,255,0)");
  });

  it("makes ZORP once, then only switches it", () => {
    const first = zorpCommands("none", "protected", 3500);
    expect(first[0]).toBe('zones.createcustomzone "KOBA-ZORP" (0,0,0) 0 Box (4500,2000,4500) 1 1 0 0 1');
    expect(first.at(-1)).toBe('zones.editcustomzone "KOBA-ZORP" enabled 1');
    expect(zorpCommands("protected", "open", 3500)).toEqual(['zones.editcustomzone "KOBA-ZORP" enabled 0']);
    expect(zorpCommands("open", "open", 3500)).toEqual([]);
  });

  it("opens raid windows in the owner's time zone, including past midnight", () => {
    const w = parseWindows([{ day: 6, start: "22:00", end: "02:00" }, { day: 9, start: "1", end: "2" }, { day: 3, start: "18:00", end: "20:00" }]);
    expect(w).toHaveLength(2);
    const sat2330utc = new Date("2026-12-12T23:30:00Z"); // Saturday
    const sun0130utc = new Date("2026-12-13T01:30:00Z");
    const sun0300utc = new Date("2026-12-13T03:00:00Z");
    expect(openWindow(w, "UTC", sat2330utc)).not.toBeNull();
    expect(openWindow(w, "UTC", sun0130utc)).not.toBeNull();
    expect(openWindow(w, "UTC", sun0300utc)).toBeNull();
    // 23:30 UTC on Saturday is 18:30 in New York: not in the window there.
    expect(openWindow(w, "America/New_York", sat2330utc)).toBeNull();
    expect(nextWindowLabel(w, "UTC", sun0300utc)).toBe("Wed 18:00");
    expect(zorpWanted({ enabled: true, windows: w, timeZone: "UTC" }, sat2330utc)).toBe("open");
    expect(zorpWanted({ enabled: true, windows: w, timeZone: "UTC" }, sun0300utc)).toBe("protected");
    expect(zorpWanted({ enabled: false, windows: w, timeZone: "UTC" }, sun0300utc)).toBe("off");
  });

  it("builds ORP zones as tall boxes and switches their rules", () => {
    const zone = { zoneName: "ORP-1", x: 100, y: 0, z: -50, applied: "none", state: "protected" };
    const make = orpCommands(zone, setting);
    expect(make[0]).toBe('zones.createcustomzone "ORP-1" (100,0,-50) 0 Box (80,400,80) 0 0 0 0 1');
    expect(make.at(-1)).toBe('zones.editcustomzone "ORP-1" color (0,255,0)');
    const flip = orpCommands({ ...zone, applied: "protected", state: "unprotected" }, setting);
    expect(flip).toContain('zones.editcustomzone "ORP-1" allowbuildingdamage 1');
    expect(flip.at(-1)).toBe('zones.editcustomzone "ORP-1" color (255,0,0)');
    expect(orpCommands({ ...zone, applied: "protected", state: "removed" }, setting)).toEqual(['zones.deletecustomzone "ORP-1"']);
    expect(orpCommands({ ...zone, applied: "none", state: "removed" }, setting)).toEqual([]);
  });
});
