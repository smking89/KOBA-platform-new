import { NextResponse, type NextRequest } from "next/server";
import { createStripe, prisma } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** Back from Stripe onboarding: check payouts, put hidden listings live, or make a fresh link. */
export async function GET(req: NextRequest) {
  const session = await getSession();
  const base = process.env.WEB_URL ?? req.nextUrl.origin;
  if (!session) return NextResponse.redirect(`${base}/market/sell`);
  const seller = await prisma.marketSeller.findUnique({ where: { id: session.userId } });
  if (!seller?.stripeAccountId) return NextResponse.redirect(`${base}/market/sell`);
  const stripe = createStripe();
  try {
    if (req.nextUrl.searchParams.get("refresh")) {
      const link = await stripe.onboardingLink(seller.stripeAccountId, `${base}/market/sell/stripe`, `${base}/market/sell/stripe?refresh=1`);
      return NextResponse.redirect(link.url);
    }
    const ready = await stripe.payoutsReady(seller.stripeAccountId);
    await prisma.marketSeller.update({ where: { id: seller.id }, data: { payoutsEnabled: ready } });
    if (ready) await prisma.marketListing.updateMany({ where: { sellerId: seller.id, status: "hidden" }, data: { status: "live" } });
    return NextResponse.redirect(`${base}/market/sell?${ready ? "saved=stripe" : "error=Stripe+still+needs+a+few+details.+Tap+Finish+Stripe+setup."}`);
  } catch {
    return NextResponse.redirect(`${base}/market/sell?error=Stripe+couldn%27t+be+reached.+Try+again.`);
  }
}
