import { describe, expect, it } from "vitest";
import { ASTRO_SHOP_LOOKS, ASTRO_SHOP_SETS, astroShopCatalogue, astroShopItem, astroShopSalesReady } from "../src/astro-shop";

describe("KOBA cosmetics shop", () => {
  it("sells the bundles and animated pieces, never pass, streak or jackpot looks", () => {
    expect(ASTRO_SHOP_SETS.map((s) => s.id)).toEqual(["radtown", "forge", "frost", "jungle", "tide", "airdrop", "neon"]);
    expect(ASTRO_SHOP_LOOKS.some((l) => l.pass || l.streak || l.jackpot)).toBe(false);
    expect(ASTRO_SHOP_LOOKS.map((l) => l.id)).toContain("name-rainbow");
    expect(ASTRO_SHOP_LOOKS.map((l) => l.id)).not.toContain("frame-gold");
  });

  it("prices bundles at the bundle price, never more than the pieces still missing", () => {
    const env = { ASTRO_SHOP_BUNDLE_CENTS: "499", ASTRO_SHOP_PIECE_CENTS: "199" };
    expect(astroShopItem("set:forge", [], env)).toMatchObject({ payCents: 499, owned: false, ownedPieces: 0 });
    expect(astroShopItem("set:forge", ["deco-forge", "fx-forge"], env)).toMatchObject({ payCents: 199, ownedPieces: 2 });
    expect(astroShopItem("set:forge", ["deco-forge", "fx-forge", "bg-forge"], env)?.owned).toBe(true);
    expect(astroShopItem("look:name-rainbow", [], env)?.payCents).toBe(199);
    expect(astroShopItem("look:deco-astro", [], env)).toBeNull();
    expect(astroShopCatalogue([], { ASTRO_SHOP_BUNDLE_CENTS: "nope" }).bundles[0]!.priceCents).toBe(499);
  });

  it("stays closed with a live Stripe key until ASTRO_SHOP_LIVE=1", () => {
    const keep = { ...process.env };
    process.env.STRIPE_SECRET_KEY = "sk_live_x";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
    expect(astroShopSalesReady(process.env).ok).toBe(false);
    expect(astroShopSalesReady({ ...process.env, ASTRO_SHOP_LIVE: "1" }).ok).toBe(true);
    process.env = keep;
  });
});
