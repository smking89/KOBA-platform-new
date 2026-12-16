import { describe, expect, it } from "vitest";
import { parseLayout } from "../src/layout";
import { MODULE_SETS, composeLayout, moduleRemoval, moduleRoles, normaliseModules } from "../src/modules";

describe("server modules", () => {
  it("every set composes into a valid layout", () => {
    for (const s of MODULE_SETS.filter((x) => !x.officialTemplateId)) {
      const layout = parseLayout(composeLayout(s.modules));
      const roles = new Set(["@everyone", ...layout.roles.map((r) => r.name)]);
      for (const c of layout.categories) {
        for (const o of c.overwrites) expect(roles.has(o.role), `${s.id} ${c.name} ${o.role}`).toBe(true);
        for (const ch of c.channels) for (const o of ch.overwrites) expect(roles.has(o.role), `${s.id} ${ch.name} ${o.role}`).toBe(true);
      }
    }
  });
  it("always keeps Core and Staff", () => {
    expect(normaliseModules(["games"])).toEqual(["core", "games", "staff"]);
  });
  it("merges the Staff category and puts Staff then Owner last", () => {
    const l = composeLayout(["support", "economy"]);
    expect(l.categories.slice(-2).map((c) => c.name)).toEqual(["Staff", "Owner"]);
    const staff = l.categories.at(-2)!;
    expect(staff.channels!.map((c) => c.name)).toEqual(["staff-panel", "ticket-logs", "Support", "shop-logs", "staff-chat", "staff-log", "Staff"]);
    expect(staff.overwrites!.find((o) => o.role === "Banker")).toBeTruthy();
    const owner = l.categories.at(-1)!;
    expect(owner.channels!.map((c) => c.name)).toEqual(["owner-panel", "bot-logs"]);
    expect(owner.overwrites!.find((o) => o.role === "Moderator")).toBeFalsy();
  });
  it("puts every player panel in Play", () => {
    const l = composeLayout(["support", "economy", "games", "community"]);
    expect(l.categories.slice(0, 3).map((c) => c.name)).toEqual(["Start here", "Play", "Chat"]);
    expect(l.categories[0]!.channels!.map((c) => c.name)).toEqual(["rules", "announcements", "verify", "welcome", "link-gamertag", "wipe-info", "server-status"]);
    expect(l.categories[1]!.channels!.map((c) => [c.name, c.panel])).toEqual([
      ["player-panel", "player"],
      ["support", "tickets"],
      ["shop", "shops"],
      ["games", "games"],
      ["lfg", "lfg"],
    ]);
    for (const r of ["Verified", "Linked", "Regular", "Veteran"]) expect(l.roles.some((x) => x.name === r)).toBe(true);
  });
  it("has the four presets plus KOBA HQ", () => {
    expect(MODULE_SETS.map((s) => s.id)).toEqual(["starter", "pvp", "network", "creator", "koba-hq"]);
  });
  it("recolours roles", () => {
    const l = composeLayout([], { Owner: "#123456", Admin: "bad" });
    expect(l.roles.find((r) => r.name === "Owner")!.color).toBe("#123456");
    expect(l.roles.find((r) => r.name === "Admin")!.color).toBe("#FF3B30");
    expect(moduleRoles(["support"]).map((r) => r.name)).toContain("Support Team");
  });
  it("removal only takes the module's own channels", () => {
    const r = moduleRemoval(["support", "economy"], "support");
    expect(r.categories).toEqual([]);
    expect(r.channels.map((c) => c.name)).toEqual(expect.arrayContaining(["support", "help-desk", "ticket-logs", "Support"]));
    expect(r.channels.map((c) => c.name)).not.toContain("staff-chat");
    expect(moduleRemoval(["support"], "core")).toEqual({ channels: [], categories: [] });
  });
});
