import { describe, expect, it } from "vitest";
import { CONSOLE_ITEMS, ITEM_CATEGORIES, getItem, itemsForGuild, searchItems } from "../src/items";

describe("console item list", () => {
  it("has unique shortnames and known categories", () => {
    const names = CONSOLE_ITEMS.map((i) => i.shortname);
    expect(new Set(names).size).toBe(names.length);
    const cats = new Set(ITEM_CATEGORIES.map((c) => c.id));
    for (const i of CONSOLE_ITEMS) expect(cats.has(i.category)).toBe(true);
    expect(CONSOLE_ITEMS.length).toBeGreaterThan(400);
  });

  it("maps display names to shortnames", () => {
    expect(getItem("rifle.ak")?.name).toBe("Assault Rifle");
  });
});

describe("searchItems", () => {
  it("finds items by display name", () => {
    expect(searchItems("assault")[0]?.shortname).toBe("rifle.ak");
  });
  it("finds items by shortname word for power users", () => {
    expect(searchItems("ak").map((i) => i.shortname)).toContain("rifle.ak");
  });
  it("filters by category", () => {
    const res = searchItems("", { category: "medical", limit: 100 });
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((i) => i.category === "medical")).toBe(true);
  });
});

describe("itemsForGuild", () => {
  it("hides, renames and adds items", () => {
    const items = itemsForGuild([
      { shortname: "rifle.ak", hidden: true },
      { shortname: "bandage", name: "Bandaid" },
      { shortname: "new.console.item", name: "New Thing", category: "tools" },
    ]);
    expect(items.find((i) => i.shortname === "rifle.ak")).toBeUndefined();
    expect(items.find((i) => i.shortname === "bandage")?.name).toBe("Bandaid");
    expect(items.find((i) => i.shortname === "new.console.item")).toMatchObject({ custom: true, category: "tools" });
  });
});
