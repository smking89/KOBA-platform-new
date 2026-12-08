/**
 * KOBAbot plans for server owners, sold per Discord server on koba.games (ported from the old site:
 * same tiers, limits and Stripe price env names, so one .env works for both).
 * Basic is free. Pro and Max renew monthly, every 3 or 6 months, or yearly, or are bought once for
 * life (Founder, limited slots). Extra game servers are an add-on, monthly or yearly only.
 * Price IDs are read from the environment; they are public IDs, not secrets.
 */
export type PlanTier = "basic" | "pro" | "max";
export type PaidTier = Exclude<PlanTier, "basic">;
export type BillingPeriod = "month" | "quarter" | "half" | "year" | "lifetime";

export const BILLING_PERIODS: { id: BillingPeriod; label: string }[] = [
  { id: "month", label: "Monthly" },
  { id: "quarter", label: "Every 3 months" },
  { id: "half", label: "Every 6 months" },
  { id: "year", label: "Yearly" },
  { id: "lifetime", label: "Founder, for life" },
];

/** Env names for each Stripe price. */
export const PLAN_PRICE_ENV: Record<PaidTier, Record<BillingPeriod, string>> & { extraServer: { month: string; year: string } } = {
  pro: { month: "STRIPE_PRICE_PRO", quarter: "STRIPE_PRICE_PRO_3MO", half: "STRIPE_PRICE_PRO_6MO", year: "STRIPE_PRICE_PRO_ANNUAL", lifetime: "STRIPE_PRICE_PRO_LIFETIME" },
  max: { month: "STRIPE_PRICE_MAX", quarter: "STRIPE_PRICE_MAX_3MO", half: "STRIPE_PRICE_MAX_6MO", year: "STRIPE_PRICE_MAX_ANNUAL", lifetime: "STRIPE_PRICE_MAX_LIFETIME" },
  extraServer: { month: "STRIPE_PRICE_SEAT", year: "STRIPE_PRICE_SEAT_ANNUAL" },
};

/** Shown prices (Stripe is the source of truth for what is charged). */
export const PLAN_PRICE_LABELS: Record<PaidTier, Record<BillingPeriod, string>> & { extraServer: { month: string; year: string } } = {
  pro: { month: "$9.99/mo", quarter: "$26.99 / 3 mo", half: "$49.99 / 6 mo", year: "$99/yr", lifetime: "$179.99 once" },
  max: { month: "$17.99/mo", quarter: "$47.99 / 3 mo", half: "$89.99 / 6 mo", year: "$179/yr", lifetime: "$299.99 once" },
  extraServer: { month: "$4.99/mo", year: "$49.90/yr" },
};

export interface PlanLimits {
  discordServers: number;
  gameServers: number;
  activeGiveaways: number;
  hostedGiveawayPages: number;
  hostedEntrants: number;
  analyticsDays: number;
  scheduledTasks: number;
  /** null = unlimited. */
  savedTemplates: number | null;
}

export const PLANS: Record<PlanTier, { id: PlanTier; label: string; tagline: string; limits: PlanLimits; includes: string[] }> = {
  basic: {
    id: "basic",
    label: "Basic",
    tagline: "A new server getting started",
    limits: { discordServers: 1, gameServers: 1, activeGiveaways: 1, hostedGiveawayPages: 0, hostedEntrants: 0, analyticsDays: 14, scheduledTasks: 3, savedTemplates: 1 },
    includes: ["Core bot: economy, shops, kits, daily rewards, tickets, moderation, LFG", "Core games", "Live stats and killfeed", "1 active giveaway", "14 days of analytics", "3 scheduled tasks", "1 saved template"],
  },
  pro: {
    id: "pro",
    label: "Pro",
    tagline: "One growing community",
    limits: { discordServers: 1, gameServers: 1, activeGiveaways: 5, hostedGiveawayPages: 1, hostedEntrants: 5_000, analyticsDays: 90, scheduledTasks: 25, savedTemplates: null },
    includes: ["Everything in Basic", "1 Discord + 1 game server (extra game servers $4.99/mo each)", "Backup and restore", "Every game, plus jackpot and raffle", "Full telemetry and filters", "5 active giveaways, 1 branded giveaway page", "90 days of analytics + CSV", "25 scheduled tasks", "Every template"],
  },
  max: {
    id: "max",
    label: "Max",
    tagline: "A main server plus a second or test server",
    limits: { discordServers: 2, gameServers: 3, activeGiveaways: 15, hostedGiveawayPages: 5, hostedEntrants: 25_000, analyticsDays: 365, scheduledTasks: 100, savedTemplates: null },
    includes: ["Everything in Pro", "2 Discord + 3 game servers (extra game servers $4.99/mo each)", "Automatic backups", "Network events and network-wide telemetry", "15 active giveaways, 5 branded giveaway pages", "365 days of analytics", "100 scheduled tasks", "Custom templates"],
  },
};

export const MAX_EXTRA_SERVERS = 10;

/** The Stripe price for a tier and period, or null when that option isn't set up. */
export function planPrice(tier: PaidTier, period: BillingPeriod, env: Record<string, string | undefined> = process.env): string | null {
  const v = env[PLAN_PRICE_ENV[tier][period]]?.trim();
  return v && v.startsWith("price_") ? v : null;
}

/** The extra game server add-on price. Only monthly and yearly plans can carry it. */
export function extraServerPrice(period: BillingPeriod, env: Record<string, string | undefined> = process.env): string | null {
  if (period !== "month" && period !== "year") return null;
  const v = env[PLAN_PRICE_ENV.extraServer[period]]?.trim();
  return v && v.startsWith("price_") ? v : null;
}

/** Which tier and period a Stripe price belongs to (for webhooks). */
export function planForPrice(priceId: string, env: Record<string, string | undefined> = process.env): { tier: PaidTier | "extraServer"; period: BillingPeriod } | null {
  for (const tier of ["pro", "max"] as const) for (const p of BILLING_PERIODS) if (planPrice(tier, p.id, env) === priceId) return { tier, period: p.id };
  for (const p of ["month", "year"] as const) if (extraServerPrice(p, env) === priceId) return { tier: "extraServer", period: p };
  return null;
}

/**
 * Loyalty badges (koba, 2026-12-08): server owners earn them while they have an ACTIVE PAID Pro or
 * Max plan (subscription or Founder lifetime). The free Basic plan and free trials don't earn them.
 */
export function earnsLoyaltyBadges(plan: { tier: PlanTier; status: "active" | "trialing" | "past_due" | "canceled" | "none"; lifetime?: boolean }): boolean {
  if (plan.tier === "basic") return false;
  return plan.lifetime === true || plan.status === "active";
}
