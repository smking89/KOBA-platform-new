import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A small Stripe client for the marketplace: sellers are Accounts v2 connected accounts with the
 * recipient configuration (Stripe's recommendation for new marketplaces), buyers pay through Checkout,
 * and each sale is a destination charge with KOBA's application fee.
 * No SDK: plain fetch, so it can be tested with a fake fetch. Needs STRIPE_SECRET_KEY and
 * STRIPE_WEBHOOK_SECRET; without them the marketplace shows "payments are not set up yet".
 */

type Fetch = typeof fetch;

export class StripeError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function stripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET;
}

/** KOBA's share of a VIP store sale, in basis points. 0 unless VIP_FEE_BPS is set. */
export function vipFeeCents(amountCents: number): number {
  const bps = Math.min(3000, Math.max(0, Number(process.env.VIP_FEE_BPS ?? 0) || 0));
  return Math.round((amountCents * bps) / 10_000);
}

/** KOBA's share of each sale, in basis points (default 10%). */
export function platformFeeCents(amountCents: number): number {
  const bps = Math.min(5000, Math.max(0, Number(process.env.MARKET_FEE_BPS ?? 1000) || 0));
  return Math.round((amountCents * bps) / 10_000);
}

/** Flattens {a:{b:1}} into a[b]=1 for the v1 form API. */
export function formEncode(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === "object" ? out.push(...formEncode(item as Record<string, unknown>, `${key}[${i}]`)) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`)));
    else if (typeof v === "object") out.push(...formEncode(v as Record<string, unknown>, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

/** The parts of a Stripe subscription KOBA reads. current_period_end moved onto the items in newer API versions. */
export type StripeSubscription = {
  id: string;
  status: string;
  customer: string | { id: string } | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number | null;
  items?: { data?: { current_period_end?: number | null }[] };
  metadata?: Record<string, string>;
};

export function createStripe(opts: { key?: string; fetchImpl?: Fetch; v2Version?: string } = {}) {
  const key = opts.key ?? process.env.STRIPE_SECRET_KEY ?? "";
  const f = opts.fetchImpl ?? fetch;
  const v2Version = opts.v2Version ?? process.env.STRIPE_V2_API_VERSION ?? "2025-10-29.preview";

  async function call<T>(method: string, path: string, body?: Record<string, unknown>, v2 = path.startsWith("/v2/"), idempotencyKey?: string): Promise<T> {
    if (!key) throw new StripeError("Payments are not set up yet.", 503);
    const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
    let payload: string | undefined;
    if (body) {
      if (v2) {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
      } else {
        headers["Content-Type"] = "application/x-www-form-urlencoded";
        payload = formEncode(body).join("&");
      }
    }
    if (v2) headers["Stripe-Version"] = v2Version;
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    const res = await f(`https://api.stripe.com${path}`, { method, headers, body: payload });
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
    if (!res.ok) throw new StripeError(json.error?.message ?? `Stripe answered ${res.status}`, res.status);
    return json;
  }

  return {
    /** A seller's connected account: Express dashboard, KOBA collects fees and covers losses. */
    createSellerAccount: (input: { email: string; name: string; country?: string }) =>
      call<{ id: string }>("POST", "/v2/core/accounts", {
        contact_email: input.email,
        display_name: input.name,
        dashboard: "express",
        ...(input.country ? { identity: { country: input.country } } : {}),
        defaults: { responsibilities: { fees_collector: "application", losses_collector: "application" } },
        configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } } },
        include: ["configuration.recipient"],
      }),

    onboardingLink: (account: string, returnUrl: string, refreshUrl: string) =>
      call<{ url: string }>("POST", "/v2/core/account_links", {
        account,
        use_case: { type: "account_onboarding", account_onboarding: { configurations: ["recipient"], return_url: returnUrl, refresh_url: refreshUrl } },
      }),

    /** true once the seller can receive transfers. */
    async payoutsReady(account: string): Promise<boolean> {
      const a = await call<{ configuration?: { recipient?: { capabilities?: { stripe_balance?: { stripe_transfers?: { status?: string } } } } } }>(
        "GET",
        `/v2/core/accounts/${encodeURIComponent(account)}?include=configuration.recipient`,
      );
      return a.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status === "active";
    },

    checkout: (input: { name: string; description?: string; amountCents: number; currency: string; feeCents: number; destination: string; orderId: string; successUrl: string; cancelUrl: string }) =>
      call<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
        mode: "payment",
        client_reference_id: input.orderId,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        metadata: { orderId: input.orderId },
        line_items: [
          {
            quantity: 1,
            price_data: { currency: input.currency, unit_amount: input.amountCents, product_data: { name: input.name.slice(0, 120), ...(input.description ? { description: input.description.slice(0, 300) } : {}) } },
          },
        ],
        payment_intent_data: { application_fee_amount: input.feeCents, transfer_data: { destination: input.destination }, metadata: { orderId: input.orderId } },
      }),

    /**
     * A VIP role from a server's VIP store: a destination charge straight to the server owner's
     * connected account. KOBA's fee is VIP_FEE_BPS (0 unless set).
     */
    vipCheckout: (input: { name: string; description?: string; amountCents: number; currency: string; feeCents: number; destination: string; purchaseId: string; successUrl: string; cancelUrl: string }) =>
      call<{ id: string; url: string }>(
        "POST",
        "/v1/checkout/sessions",
        {
          mode: "payment",
          client_reference_id: input.purchaseId,
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          metadata: { vipPurchaseId: input.purchaseId },
          line_items: [
            {
              quantity: 1,
              price_data: { currency: input.currency, unit_amount: input.amountCents, product_data: { name: input.name.slice(0, 120), ...(input.description ? { description: input.description.slice(0, 300) } : {}) } },
            },
          ],
          payment_intent_data: {
            ...(input.feeCents > 0 ? { application_fee_amount: input.feeCents } : {}),
            transfer_data: { destination: input.destination },
            metadata: { vipPurchaseId: input.purchaseId },
          },
        },
        false,
        `koba-vip-${input.purchaseId}`,
      ),

    /** A cart: one payment to KOBA, sellers are paid later by transfers from it. */
    cartCheckout: (input: { lines: { name: string; description?: string; amountCents: number }[]; currency: string; checkoutId: string; successUrl: string; cancelUrl: string }) =>
      call<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
        mode: "payment",
        client_reference_id: input.checkoutId,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        metadata: { checkoutId: input.checkoutId },
        line_items: input.lines.map((l) => ({
          quantity: 1,
          price_data: { currency: input.currency, unit_amount: l.amountCents, product_data: { name: l.name.slice(0, 120), ...(l.description ? { description: l.description.slice(0, 300) } : {}) } },
        })),
        payment_intent_data: { transfer_group: input.checkoutId, metadata: { checkoutId: input.checkoutId } },
      }),

    /** A KOBA coin pack: paid to KOBA's own account, nothing transferred to anyone. */
    coinCheckout: (input: { coins: number; amountCents: number; currency: string; purchaseId: string; userId: string; successUrl: string; cancelUrl: string }) =>
      call<{ id: string; url: string }>(
        "POST",
        "/v1/checkout/sessions",
        {
          mode: "payment",
          client_reference_id: input.purchaseId,
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          metadata: { coinPurchaseId: input.purchaseId, userId: input.userId },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: input.currency,
                unit_amount: input.amountCents,
                product_data: {
                  name: `${input.coins.toLocaleString("en-US")} KOBA coins`,
                  description: "For KOBA ads and boosts. Non-refundable, no cash value, can't be cashed out or sent to other players.",
                },
              },
            },
          ],
          payment_intent_data: { metadata: { coinPurchaseId: input.purchaseId } },
        },
        false,
        `koba-coins-${input.purchaseId}`,
      ),

    /** The KOBA Astro pass: a monthly subscription paid to KOBA's own account (no Stripe product needed: inline price). */
    astroPassCheckout: (input: { accountId: string; amountCents: number; currency: string; customer?: string | null; email?: string | null; successUrl: string; cancelUrl: string; attempt: string }) =>
      call<{ id: string; url: string }>(
        "POST",
        "/v1/checkout/sessions",
        {
          mode: "subscription",
          client_reference_id: input.accountId,
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          ...(input.customer ? { customer: input.customer } : input.email ? { customer_email: input.email } : {}),
          metadata: { astroPassAccountId: input.accountId },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: input.currency,
                unit_amount: input.amountCents,
                recurring: { interval: "month" },
                product_data: { name: "KOBA Astro pass", description: "Double check-in points, an extra free spin every week, 3 pass-only looks and the Astro badge. Cancel any time." },
              },
            },
          ],
          subscription_data: { metadata: { astroPassAccountId: input.accountId } },
        },
        false,
        `koba-astro-pass-${input.attempt}`,
      ),

    /** A KOBA cosmetics shop order (a bundle or one look): a one-off payment to KOBA's own account. */
    astroShopCheckout: (input: { purchaseId: string; accountId: string; name: string; description: string; amountCents: number; currency: string; email?: string | null; successUrl: string; cancelUrl: string }) =>
      call<{ id: string; url: string }>(
        "POST",
        "/v1/checkout/sessions",
        {
          mode: "payment",
          client_reference_id: input.accountId,
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          ...(input.email ? { customer_email: input.email } : {}),
          metadata: { astroPurchaseId: input.purchaseId },
          line_items: [{ quantity: 1, price_data: { currency: input.currency, unit_amount: input.amountCents, product_data: { name: input.name, description: input.description } } }],
          payment_intent_data: { metadata: { astroPurchaseId: input.purchaseId } },
        },
        false,
        `koba-astro-shop-${input.purchaseId}`,
      ),

    /** A subscription as Stripe has it now (status, paid-up time). */
    subscription: (id: string) => call<StripeSubscription>("GET", `/v1/subscriptions/${encodeURIComponent(id)}`),

    /** Stop (or keep) renewing at the end of the paid month. */
    setCancelAtPeriodEnd: (id: string, cancel: boolean) => call<StripeSubscription>("POST", `/v1/subscriptions/${encodeURIComponent(id)}`, { cancel_at_period_end: cancel }),

    /** The charge behind a payment, to fund seller transfers from. */
    async chargeOf(paymentIntent: string): Promise<string | null> {
      const pi = await call<{ latest_charge?: string | null }>("GET", `/v1/payment_intents/${encodeURIComponent(paymentIntent)}`);
      return pi.latest_charge ?? null;
    },

    /** Pays a seller their share once their kit is delivered. Safe to retry: keyed by order. */
    transfer: (input: { amountCents: number; currency: string; destination: string; sourceCharge: string; group: string; orderId: string }) =>
      call<{ id: string }>(
        "POST",
        "/v1/transfers",
        { amount: input.amountCents, currency: input.currency, destination: input.destination, source_transaction: input.sourceCharge, transfer_group: input.group, metadata: { orderId: input.orderId } },
        false,
        `koba-transfer-${input.orderId}`,
      ),

    /** Refunds part of a cart payment (one kit that couldn't be delivered). */
    partialRefund: (paymentIntent: string, amountCents: number, orderId: string) =>
      call<{ id: string }>("POST", "/v1/refunds", { payment_intent: paymentIntent, amount: amountCents, metadata: { orderId } }, false, `koba-refund-${orderId}`),

    /** Full refund, taking the seller's share and KOBA's fee back too. */
    refund: (paymentIntent: string, key?: string) => call<{ id: string }>("POST", "/v1/refunds", { payment_intent: paymentIntent, reverse_transfer: true, refund_application_fee: true }, false, key),
  };
}

/** Checks a Stripe-Signature header (t=…,v1=…) against the raw body. Rejects anything over 5 minutes old. */
export function verifyStripeSignature(rawBody: string, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i), p.slice(i + 1)];
    }),
  ) as Record<string, string>;
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  const sigs = header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .map((p) => Buffer.from(p.slice(3), "hex"));
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}
