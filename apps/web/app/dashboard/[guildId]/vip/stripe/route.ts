import { NextResponse, type NextRequest } from "next/server";
import { createStripe, getVipSettings, prisma } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** Back from Stripe onboarding for the VIP store: checks the payee's account, or makes a fresh link. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const base = process.env.WEB_URL ?? req.nextUrl.origin;
  const page = `${base}/dashboard/${guildId}/vip`;
  const session = await getSession();
  if (!session) return NextResponse.redirect(page);
  const s = await getVipSettings(guildId);
  // Only the person who connected their own Stripe account comes back here.
  if (s.sellerId !== session.userId) return NextResponse.redirect(page);
  const seller = await prisma.marketSeller.findUnique({ where: { id: session.userId } });
  if (!seller?.stripeAccountId) return NextResponse.redirect(page);
  const stripe = createStripe();
  try {
    if (req.nextUrl.searchParams.get("refresh")) {
      const back = `${base}/dashboard/${guildId}/vip/stripe`;
      return NextResponse.redirect((await stripe.onboardingLink(seller.stripeAccountId, back, `${back}?refresh=1`)).url);
    }
    const ready = await stripe.payoutsReady(seller.stripeAccountId);
    await prisma.marketSeller.update({ where: { id: seller.id }, data: { payoutsEnabled: ready } });
    return NextResponse.redirect(`${page}?${ready ? "saved=stripe" : "error=Stripe+still+needs+a+few+details.+Tap+Finish+Stripe+setup."}`);
  } catch {
    return NextResponse.redirect(`${page}?error=Stripe+couldn%27t+be+reached.+Try+again.`);
  }
}
