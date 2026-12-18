/**
 * The KOBA Astro pass: $5.95 a month, paid with real money through Stripe (a subscription on KOBA's own Stripe
 * account; KOBA coins are never used for it). While it is paid up, astro.ts gives the boost pack: double check-in
 * points, one extra free spin each week, three pass-only looks and the Astro badge on the player's card.
 *
 * Stripe is the source of truth. The webhook (checkout.session.completed, and customer.subscription.* when that event
 * is switched on) and a refresh when the player opens the page copy the subscription here and into the player's
 * AstroProfile (passUntil), so the KOBA app, the site and Rivals all see the same pass.
 *
 * No live money until koba says go: with an sk_live_ key, sales stay closed unless ASTRO_PASS_LIVE=1.
 */
import { randomBytes } from "node:crypto";
import { changeAstro } from "./astro";
import { prisma } from "./db";
import { UserError } from "./errors";
import { type StripeSubscription, createStripe, stripeConfigured } from "./stripe";

export const ASTRO_PASS_PRICE_CENTS = 595;
export const ASTRO_PASS_PERKS = ["Double check-in points", "One extra free spin every week", "3 pass-only looks: Astro frame, Astro ring, Astro nebula card", "The Astro badge on your card"] as const;

/** Statuses that still count as paid up (until the paid month ends). past_due = Stripe is retrying the card. */
const PAID = new Set(["active", "trialing", "past_due"]);
/** How long a stored copy is trusted before the page asks Stripe again. */
const STALE_MS = 6 * 3_600_000;

export function astroPassSalesReady(env: Record<string, string | undefined> = process.env): { ok: boolean; reason?: string } {
  if (!stripeConfigured()) return { ok: false, reason: "The Astro pass isn't on sale yet." };
  if ((env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_") && env.ASTRO_PASS_LIVE !== "1") return { ok: false, reason: "The Astro pass isn't on sale yet." };
  return { ok: true };
}

type StripeLike = Pick<ReturnType<typeof createStripe>, "astroPassCheckout" | "subscription" | "setCancelAtPeriodEnd">;

const periodEnd = (s: StripeSubscription) => {
  const t = s.current_period_end ?? s.items?.data?.[0]?.current_period_end ?? null;
  return t ? new Date(t * 1000) : null;
};
const customerId = (s: StripeSubscription) => (typeof s.customer === "string" ? s.customer : s.customer?.id ?? null);

/** The player's pass as the site shows it. */
export async function astroPassStatus(accountId: string, now = Date.now()) {
  const row = await prisma.astroPass.findUnique({ where: { accountId } });
  const until = row?.currentPeriodEnd?.getTime() ?? null;
  const active = !!row && PAID.has(row.status) && !!until && until > now;
  return { active, status: row?.status ?? null, until: active ? until : null, renews: active && !row!.cancelAtPeriodEnd, pastDue: row?.status === "past_due" };
}

/** Starts Stripe Checkout for the pass. The pass turns on from the webhook (or the success page), never here. */
export async function startAstroPass(accountId: string, urls: { success: string; cancel: string }, stripe: StripeLike = createStripe()) {
  const ready = astroPassSalesReady();
  if (!ready.ok) throw new UserError("astro_pass_sales", ready.reason!);
  const [status, row, account] = await Promise.all([astroPassStatus(accountId), prisma.astroPass.findUnique({ where: { accountId } }), prisma.kobaAccount.findUnique({ where: { id: accountId }, select: { email: true } })]);
  if (status.active) throw new UserError("astro_pass_active", "Your Astro pass is already on.");
  const session = await stripe.astroPassCheckout({
    accountId,
    amountCents: ASTRO_PASS_PRICE_CENTS,
    currency: "usd",
    customer: row?.stripeCustomerId,
    email: account?.email,
    successUrl: urls.success,
    cancelUrl: urls.cancel,
    attempt: `${accountId}-${randomBytes(6).toString("hex")}`,
  });
  await prisma.astroPass.upsert({
    where: { accountId },
    create: { accountId, status: "pending", checkoutSessionId: session.id },
    update: { checkoutSessionId: session.id, ...(row && PAID.has(row.status) ? {} : { status: "pending" }) },
  });
  return { url: session.url };
}

/** Copies a Stripe subscription onto the account: the pass row, and passUntil on the central Astro store. */
export async function syncAstroPass(accountId: string, sub: StripeSubscription) {
  const end = periodEnd(sub);
  const row = await prisma.astroPass.findUnique({ where: { accountId } });
  // Another, older subscription finishing must not switch off a newer one.
  if (row?.stripeSubscriptionId && row.stripeSubscriptionId !== sub.id && PAID.has(row.status) && !PAID.has(sub.status)) return row;
  const data = { status: sub.status, stripeSubscriptionId: sub.id, stripeCustomerId: customerId(sub) ?? row?.stripeCustomerId ?? null, currentPeriodEnd: end, cancelAtPeriodEnd: !!sub.cancel_at_period_end };
  const saved = await prisma.astroPass.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
  const until = PAID.has(sub.status) && end ? end.getTime() : null;
  await changeAstro(accountId, (a) => {
    a.passUntil = until;
  });
  return saved;
}

/**
 * From the Stripe webhook when a pass checkout is paid. Only the checkout this account started counts, and the
 * subscription is read back from Stripe rather than trusted from the event.
 */
export async function markAstroPassCheckout(input: { sessionId: string; subscriptionId: string | null; accountId: string }, stripe: StripeLike = createStripe()) {
  if (!input.subscriptionId) return null;
  const row = await prisma.astroPass.findUnique({ where: { accountId: input.accountId } });
  if (!row || row.checkoutSessionId !== input.sessionId) return null;
  const sub = await stripe.subscription(input.subscriptionId);
  if (sub.metadata?.astroPassAccountId && sub.metadata.astroPassAccountId !== input.accountId) return null;
  return syncAstroPass(input.accountId, sub);
}

/** From the webhook for customer.subscription.created/updated/deleted: read back from Stripe, then copied. */
export async function astroPassSubscriptionEvent(subscriptionId: string, stripe: StripeLike = createStripe()) {
  const sub = await stripe.subscription(subscriptionId);
  const accountId = sub.metadata?.astroPassAccountId;
  if (!accountId) return null;
  const row = await prisma.astroPass.findUnique({ where: { accountId } });
  if (!row) return null; // only subscriptions that started from a KOBA checkout
  return syncAstroPass(accountId, sub);
}

/**
 * Asks Stripe again when the stored copy is old or the paid month has ended, so renewals and cancellations show up
 * even if the subscription webhook events aren't switched on. Never throws: a Stripe hiccup keeps the stored copy.
 */
export async function refreshAstroPass(accountId: string, opts: { force?: boolean; now?: number } = {}, stripe: StripeLike = createStripe()) {
  const now = opts.now ?? Date.now();
  const row = await prisma.astroPass.findUnique({ where: { accountId } });
  if (!row?.stripeSubscriptionId || !stripeConfigured()) return astroPassStatus(accountId, now);
  const stale = now - row.updatedAt.getTime() > STALE_MS || (row.currentPeriodEnd?.getTime() ?? 0) < now;
  if (opts.force || stale) {
    try {
      await syncAstroPass(accountId, await stripe.subscription(row.stripeSubscriptionId));
    } catch (e) {
      console.error("astro pass refresh:", e);
    }
  }
  return astroPassStatus(accountId, now);
}

/** Cancel (stops renewing at the end of the paid month) or keep renewing. */
export async function setAstroPassRenewal(accountId: string, renew: boolean, stripe: StripeLike = createStripe()) {
  const row = await prisma.astroPass.findUnique({ where: { accountId } });
  if (!row?.stripeSubscriptionId || !PAID.has(row.status)) throw new UserError("astro_pass_none", "You don't have an Astro pass to change.");
  return syncAstroPass(accountId, await stripe.setCancelAtPeriodEnd(row.stripeSubscriptionId, !renew));
}
