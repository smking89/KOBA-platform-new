import { afterEach, describe, expect, it } from "vitest";
import {
  EVERYONE,
  captureLayout,
  layoutSize,
  parseLayout,
  permissionBits,
  permissionNames,
  unknownRoles,
  type ApiChannel,
  type ApiRole,
} from "../src/layout";
import { PREBUILT_TEMPLATES, canUseTemplate, getPrebuiltTemplate } from "../src/templates";

describe("prebuilt templates", () => {
  it("are valid and only refer to roles they create", () => {
    expect(PREBUILT_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    for (const t of PREBUILT_TEMPLATES) {
      expect(unknownRoles(t.layout), t.id).toEqual([]);
      const size = layoutSize(t.layout);
      expect(size.channels, t.id).toBeLessThan(60);
      expect(new Set(t.layout.roles.map((r) => r.name)).size, t.id).toBe(t.layout.roles.length);
      for (const r of t.layout.roles) expect(r.color, `${t.id} ${r.name}`).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it("never grant Administrator", () => {
    const json = JSON.stringify(PREBUILT_TEMPLATES);
    expect(json).not.toContain("Administrator");
  });

  describe("KOBA Official HQ", () => {
    afterEach(() => {
      delete process.env.KOBA_OFFICIAL_GUILD_ID;
    });
    const official = getPrebuiltTemplate("koba-official")!;
    it("is locked to the official guild", () => {
      expect(official.officialOnly).toBe(true);
      expect(canUseTemplate(official, "123")).toBe(false);
      process.env.KOBA_OFFICIAL_GUILD_ID = "123";
      expect(canUseTemplate(official, "123")).toBe(true);
      expect(canUseTemplate(official, "456")).toBe(false);
    });
    it("other templates work anywhere", () => {
      expect(canUseTemplate(getPrebuiltTemplate("single-server")!, "456")).toBe(true);
    });
  });
});

describe("layouts", () => {
  it("convert permissions both ways", () => {
    const bits = permissionBits(["ViewChannel", "SendMessages"]);
    expect(bits).toBe(1024n + 2048n);
    expect(permissionNames(bits.toString())).toEqual(["ViewChannel", "SendMessages"]);
  });

  it("reject bad input", () => {
    expect(() => parseLayout({ roles: [{ name: "x", color: "red" }] })).toThrow();
    expect(() => parseLayout({ roles: [{ name: "x", permissions: ["Administrator"] }] })).toThrow();
  });

  it("find overwrites naming missing roles", () => {
    const layout = parseLayout({ categories: [{ name: "a", channels: [{ name: "b", overwrites: [{ role: "Ghost", allow: ["ViewChannel"] }] }] }] });
    expect(unknownRoles(layout)).toEqual(["Ghost"]);
    expect(unknownRoles(layout, ["ghost"])).toEqual([]);
  });

  it("capture a live server", () => {
    const g = "1";
    const roles: ApiRole[] = [
      { id: g, name: "@everyone", color: 0, hoist: false, mentionable: false, permissions: "0", position: 0, managed: false },
      { id: "2", name: "Admin", color: 0xe10600, hoist: true, mentionable: false, permissions: String(1n << 1n), position: 2, managed: false },
      { id: "3", name: "KOBAbot", color: 0, hoist: false, mentionable: false, permissions: "8", position: 3, managed: true },
    ];
    const channels: ApiChannel[] = [
      { id: "10", name: "Info", type: 4, position: 0, permission_overwrites: [] },
      { id: "11", name: "rules", type: 0, position: 1, parent_id: "10", topic: "Read me", permission_overwrites: [{ id: g, type: 0, allow: "0", deny: "2048" }, { id: "99", type: 1, allow: "1024", deny: "0" }] },
      { id: "12", name: "lobby", type: 2, position: 2 },
    ];
    const layout = captureLayout(g, roles, channels);
    expect(layout.roles).toEqual([{ name: "Admin", color: "#E10600", hoist: true, mentionable: false, permissions: ["KickMembers"] }]);
    expect(layout.categories.map((c) => c.name)).toEqual(["Uncategorized", "Info"]);
    expect(layout.categories[0]!.channels[0]).toMatchObject({ name: "lobby", type: "voice" });
    expect(layout.categories[1]!.channels[0]).toMatchObject({ name: "rules", topic: "Read me", overwrites: [{ role: EVERYONE, allow: [], deny: ["SendMessages"] }] });
  });
});
