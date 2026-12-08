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
  it("merges the Staff category and puts it last", () => {
    const l = composeLayout(["support", "economy"]);
    const staff = l.categories.at(-1)!;
    expect(staff.name).toBe("Staff");
    expect(staff.channels!.map((c) => c.name)).toEqual(["ticket-logs", "shop-logs", "staff-chat", "staff-panel", "bot-logs", "Staff"]);
    expect(staff.overwrites!.find((o) => o.role === "Banker")).toBeTruthy();
  });
  it("recolours roles", () => {
    const l = composeLayout([], { Owner: "#123456", Admin: "bad" });
    expect(l.roles.find((r) => r.name === "Owner")!.color).toBe("#123456");
    expect(l.roles.find((r) => r.name === "Admin")!.color).toBe("#FF3B30");
    expect(moduleRoles(["support"]).map((r) => r.name)).toContain("Support Team");
  });
  it("removal only takes the module's own channels", () => {
    const r = moduleRemoval(["support", "economy"], "support");
    expect(r.categories).toEqual(["Support"]);
    expect(r.channels.map((c) => c.name)).toContain("ticket-logs");
    expect(r.channels.map((c) => c.name)).not.toContain("staff-chat");
    expect(moduleRemoval(["support"], "core")).toEqual({ channels: [], categories: [] });
  });
});
