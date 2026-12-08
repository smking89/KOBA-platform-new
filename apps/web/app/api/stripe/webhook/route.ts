import { NextResponse, type NextRequest } from "next/server";
import { deliverOrder, markOrderPaid, verifyStripeSignature } from "@kobabot/core";

/** Stripe webhook: a paid checkout starts delivery. Signature checked against the raw body. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET ?? "")) {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }
  const event = JSON.parse(raw) as { type: string; data: { object: { id: string; payment_status?: string; payment_intent?: string | null } } };
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object;
    if (s.payment_status === "paid") {
      const order = await markOrderPaid(s.id, s.payment_intent ?? null);
      // First try now; the bot retries every few minutes if the player is offline.
      if (order) await deliverOrder(order.id).catch((err) => console.error("deliver:", err));
    }
  }
  return NextResponse.json({ received: true });
}
