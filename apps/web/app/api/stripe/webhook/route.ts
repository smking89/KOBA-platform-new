import { NextResponse, type NextRequest } from "next/server";
import { astroPassSubscriptionEvent, deliverOrder, markAstroPassCheckout, markAstroPurchasePaid, markCheckoutPaid, markCoinPurchasePaid, markOrderPaid, markVipPaid, verifyStripeSignature } from "@kobabot/core";

/** Stripe webhook: a paid checkout starts delivery, credits a KOBA coin pack, pays for a VIP role, turns on the Astro pass, or gives looks bought in the KOBA cosmetics shop. Signature checked against the raw body. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET ?? "")) {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }
  const event = JSON.parse(raw) as { type: string; data: { object: { id: string; mode?: string; subscription?: string | null; payment_status?: string; payment_intent?: string | null; amount_total?: number | null; metadata?: Record<string, string> } } };
  if (event.type.startsWith("customer.subscription.") && event.data.object.metadata?.astroPassAccountId) {
    // The Astro pass renewed, was cancelled or ran out (only when these events are switched on; the page also re-checks).
    await astroPassSubscriptionEvent(event.data.object.id);
    return NextResponse.json({ received: true });
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object;
    if (s.mode === "subscription" && s.metadata?.astroPassAccountId) {
      // The Astro pass: on once Stripe has the subscription (read back from Stripe, never trusted from the event).
      if (s.payment_status === "paid" || s.payment_status === "no_payment_required") await markAstroPassCheckout({ sessionId: s.id, subscriptionId: s.subscription ?? null, accountId: s.metadata.astroPassAccountId });
    } else if (s.payment_status === "paid" && s.metadata?.astroPurchaseId) {
      // A KOBA cosmetics shop order: the looks go onto the central KOBA account once, whatever Stripe retries.
      await markAstroPurchasePaid({ purchaseId: s.metadata.astroPurchaseId, sessionId: s.id, paymentIntent: s.payment_intent ?? null, amountTotal: s.amount_total });
    } else if (s.payment_status === "paid" && s.metadata?.coinPurchaseId) {
      // A KOBA coin pack: credited once, whatever Stripe retries.
      await markCoinPurchasePaid({ purchaseId: s.metadata.coinPurchaseId, sessionId: s.id, paymentIntent: s.payment_intent ?? null, amountTotal: s.amount_total });
    } else if (s.payment_status === "paid" && s.metadata?.vipPurchaseId) {
      // A VIP role: paid to the server owner's own Stripe account. KOBAbot adds the role within a minute.
      await markVipPaid({ purchaseId: s.metadata.vipPurchaseId, sessionId: s.id, paymentIntent: s.payment_intent ?? null, amountTotal: s.amount_total });
    } else if (s.payment_status === "paid") {
      // Carts (and Buy now) carry a checkoutId; older single orders don't.
      const orders = s.metadata?.checkoutId ? await markCheckoutPaid(s.id, s.payment_intent ?? null) : [await markOrderPaid(s.id, s.payment_intent ?? null)].filter((o) => o !== null);
      // First try now; the bot retries every few minutes if the player is offline.
      for (const o of orders) await deliverOrder(o.id).catch((err) => console.error("deliver:", err));
    }
  }
  return NextResponse.json({ received: true });
}
