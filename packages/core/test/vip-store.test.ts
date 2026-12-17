import { afterEach, describe, expect, it } from "vitest";
import { createStripe, vipFeeCents } from "../src/stripe";
import { formatPrice } from "../src/vip-store";

describe("vip store", () => {
  afterEach(() => {
    delete process.env.VIP_FEE_BPS;
  });
  it("formats prices", () => {
    expect(formatPrice(999)).toBe("$9.99");
    expect(formatPrice(1000, "£")).toBe("£10");
  });
  it("takes no KOBA fee unless VIP_FEE_BPS is set", () => {
    expect(vipFeeCents(1000)).toBe(0);
    process.env.VIP_FEE_BPS = "500";
    expect(vipFeeCents(1000)).toBe(50);
  });
  it("makes a destination charge to the owner's Stripe account", async () => {
    const calls: { url: string; body: string; headers: Record<string, string> }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body), headers: init.headers as Record<string, string> });
      return new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/x" }), { status: 200 });
    }) as unknown as typeof fetch;
    const s = createStripe({ key: "sk_test_x", fetchImpl: fake });
    const out = await s.vipCheckout({ name: "VIP", amountCents: 999, currency: "usd", feeCents: 0, destination: "acct_1", purchaseId: "p1", successUrl: "https://a/vip/p1", cancelUrl: "https://a/vip/p1?cancelled=1" });
    expect(out.url).toBe("https://checkout.stripe.com/x");
    const body = decodeURIComponent(calls[0]!.body);
    expect(body).toContain("payment_intent_data[transfer_data][destination]=acct_1");
    expect(body).toContain("metadata[vipPurchaseId]=p1");
    expect(body).not.toContain("application_fee_amount");
    expect(calls[0]!.headers["Idempotency-Key"]).toBe("koba-vip-p1");
  });
});
