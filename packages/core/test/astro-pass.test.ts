import { describe, expect, it } from "vitest";
import { astroPassSalesReady } from "../src/astro-pass";

describe("Astro pass sales", () => {
  it("never takes live money until ASTRO_PASS_LIVE=1", () => {
    const old = { ...process.env };
    process.env.STRIPE_SECRET_KEY = "sk_live_x";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
    expect(astroPassSalesReady(process.env).ok).toBe(false);
    expect(astroPassSalesReady({ ...process.env, ASTRO_PASS_LIVE: "1" }).ok).toBe(true);
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    expect(astroPassSalesReady(process.env).ok).toBe(true);
    process.env = old;
  });
});
