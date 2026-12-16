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

describe("item pictures", () => {
  it("looks pictures up by shortname", async () => {
    const { itemImageUrl } = await import("../src/items");
    expect(itemImageUrl("rifle.ak", null, "https://cdn.example/items/")).toBe("https://cdn.example/items/rifle.ak.png");
  });
  it("prefers the owner's own picture", async () => {
    const { itemImageUrl } = await import("../src/items");
    expect(itemImageUrl("rifle.ak", "https://x.example/ak.png", "https://cdn.example")).toBe("https://x.example/ak.png");
  });
  it("makes self-hosted pictures absolute for Discord", async () => {
    const { absoluteItemImageUrl } = await import("../src/items");
    process.env.NEXT_PUBLIC_ITEM_IMAGE_BASE = "/items";
    expect(absoluteItemImageUrl("rifle.ak", null, "https://kobabot.gg")).toBe("https://kobabot.gg/items/rifle.ak.png");
    expect(absoluteItemImageUrl("rifle.ak", null, undefined)).toBeNull();
    delete process.env.NEXT_PUBLIC_ITEM_IMAGE_BASE;
  });
});

describe("wearable items", () => {
  it("has the backpacks and marks only things players wear as wearable", async () => {
    const { isWearable } = await import("../src/items");
    expect(getItem("largebackpack")?.name).toBe("Large Backpack");
    expect(getItem("smallbackpack")).toBeDefined();
    for (const s of ["largebackpack", "metal.facemask", "hazmatsuit", "hoodie", "roadsign.jacket", "nightvisiongoggles"]) expect(isWearable(s)).toBe(true);
    for (const s of ["rifle.ak", "horse.saddle", "horse.armor.roadsign", "clothing.mod.armorinsert_metal", "made.up"]) expect(isWearable(s)).toBe(false);
  });
});
