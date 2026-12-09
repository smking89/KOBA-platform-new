import { NextResponse, type NextRequest } from "next/server";
import { deliverOrder, markCheckoutPaid, markCoinPurchasePaid, markOrderPaid, verifyStripeSignature } from "@kobabot/core";

/** Stripe webhook: a paid checkout starts delivery, or credits a KOBA coin pack. Signature checked against the raw body. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET ?? "")) {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }
  const event = JSON.parse(raw) as { type: string; data: { object: { id: string; payment_status?: string; payment_intent?: string | null; amount_total?: number | null; metadata?: Record<string, string> } } };
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object;
    if (s.payment_status === "paid" && s.metadata?.coinPurchaseId) {
      // A KOBA coin pack: credited once, whatever Stripe retries.
      await markCoinPurchasePaid({ purchaseId: s.metadata.coinPurchaseId, sessionId: s.id, paymentIntent: s.payment_intent ?? null, amountTotal: s.amount_total });
    } else if (s.payment_status === "paid") {
      // Carts (and Buy now) carry a checkoutId; older single orders don't.
      const orders = s.metadata?.checkoutId ? await markCheckoutPaid(s.id, s.payment_intent ?? null) : [await markOrderPaid(s.id, s.payment_intent ?? null)].filter((o) => o !== null);
      // First try now; the bot retries every few minutes if the player is offline.
      for (const o of orders) await deliverOrder(o.id).catch((err) => console.error("deliver:", err));
    }
  }
  return NextResponse.json({ received: true });
}
