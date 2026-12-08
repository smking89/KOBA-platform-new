import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createStripe, formEncode, platformFeeCents, verifyStripeSignature } from "../src/stripe";

describe("stripe", () => {
  it("encodes nested form bodies", () => {
    expect(formEncode({ a: 1, b: { c: "x y" }, d: [{ e: 2 }] })).toEqual(["a=1", "b%5Bc%5D=x%20y", "d%5B0%5D%5Be%5D=2"]);
  });

  it("makes destination-charge checkouts and v2 accounts", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "x", url: "https://checkout" }), { status: 200 });
    }) as unknown as typeof fetch;
    const s = createStripe({ key: "sk_test_1", fetchImpl: fake });
    await s.checkout({ name: "Raider", amountCents: 499, currency: "usd", feeCents: 50, destination: "acct_1", orderId: "o1", successUrl: "https://a", cancelUrl: "https://b" });
    const body = decodeURIComponent(String(calls[0]!.init.body));
    expect(body).toContain("payment_intent_data[transfer_data][destination]=acct_1");
    expect(body).toContain("payment_intent_data[application_fee_amount]=50");
    await s.createSellerAccount({ email: "a@b.c", name: "Shop" });
    expect(calls[1]!.url).toBe("https://api.stripe.com/v2/core/accounts");
    expect((calls[1]!.init.headers as Record<string, string>)["Stripe-Version"]).toMatch(/preview|\d{4}/);
    expect(JSON.parse(String(calls[1]!.init.body)).configuration.recipient.capabilities.stripe_balance.stripe_transfers.requested).toBe(true);
    expect(platformFeeCents(1000)).toBe(100);
  });

  it("checks webhook signatures and their age", () => {
    const t = 1_800_000_000;
    const body = '{"id":"evt"}';
    const sig = createHmac("sha256", "whsec").update(`${t}.${body}`).digest("hex");
    expect(verifyStripeSignature(body, `t=${t},v1=${sig}`, "whsec", t * 1000)).toBe(true);
    expect(verifyStripeSignature(body + " ", `t=${t},v1=${sig}`, "whsec", t * 1000)).toBe(false);
    expect(verifyStripeSignature(body, `t=${t},v1=${sig}`, "whsec", (t + 600) * 1000)).toBe(false);
  });
});
