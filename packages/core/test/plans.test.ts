import { describe, expect, it } from "vitest";
import { extraServerPrice, planForPrice, planPrice } from "../src/plans";

const env = { STRIPE_PRICE_PRO: "price_pm", STRIPE_PRICE_MAX_6MO: "price_m6", STRIPE_PRICE_PRO_LIFETIME: "price_pl", STRIPE_PRICE_SEAT_ANNUAL: "price_sy", STRIPE_PRICE_MAX: "prod_wrong" };

describe("plan prices", () => {
  it("reads price IDs from the environment", () => {
    expect(planPrice("pro", "month", env)).toBe("price_pm");
    expect(planPrice("max", "half", env)).toBe("price_m6");
    expect(planPrice("max", "month", env)).toBeNull(); // a product ID is not a price
    expect(planPrice("pro", "year", env)).toBeNull();
  });
  it("only sells extra servers monthly or yearly", () => {
    expect(extraServerPrice("year", env)).toBe("price_sy");
    expect(extraServerPrice("half", env)).toBeNull();
  });
  it("maps a price back to its plan", () => {
    expect(planForPrice("price_pl", env)).toEqual({ tier: "pro", period: "lifetime" });
    expect(planForPrice("price_sy", env)).toEqual({ tier: "extraServer", period: "year" });
    expect(planForPrice("price_x", env)).toBeNull();
  });
});

import { earnsLoyaltyBadges } from "../src/plans";
describe("loyalty badges", () => {
  it("go only to owners with a paid Pro or Max plan", () => {
    expect(earnsLoyaltyBadges({ tier: "pro", status: "active" })).toBe(true);
    expect(earnsLoyaltyBadges({ tier: "max", status: "canceled", lifetime: true })).toBe(true);
    expect(earnsLoyaltyBadges({ tier: "basic", status: "active" })).toBe(false);
    expect(earnsLoyaltyBadges({ tier: "max", status: "trialing" })).toBe(false);
    expect(earnsLoyaltyBadges({ tier: "pro", status: "past_due" })).toBe(false);
  });
});
