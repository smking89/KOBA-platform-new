import { ASTRO_PASS_PERKS, ASTRO_PASS_PRICE_CENTS, astroPassSalesReady, astroView, cosmeticsByIds, getAstro, identitiesOf, refreshAstroPass } from "@kobabot/core";
import { PendingButton } from "@/components/PendingButton";
import { PublicShell } from "@/components/PublicShell";
import { AstroBadge, PrizeIcon } from "@/components/astro/icons";
import { requireSession } from "@/lib/session";
import { passRenewalAction, startPassAction } from "./actions";
import { AstroBoard } from "./board";

export const metadata = { title: "KOBA Astro" };

const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** KOBA Astro on the site: card, check-in, wheel and looks from the central KOBA account, plus the Astro pass. */
export default async function AstroPage({ searchParams }: { searchParams: Promise<{ pass?: string; error?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/me/astro");
  // Back from Checkout: ask Stripe straight away, in case the webhook hasn't landed yet.
  const [pass, ids] = await Promise.all([refreshAstroPass(s.userId, { force: q.pass === "welcome" }), identitiesOf(s.userId).catch(() => [])]);
  const astro = astroView(await getAstro(s.userId), Date.now());
  const creatorLooks = (await cosmeticsByIds(astro.creator.owned).catch(() => [])).map((c) => ({ id: c.id, kind: c.kind, name: c.name }));
  const sales = astroPassSalesReady();
  const name = ids[0]?.name ?? s.username;

  return (
    <PublicShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold uppercase">KOBA Astro</h1>
        {pass.active ? <AstroBadge /> : null}
      </div>

      {q.error ? (
        <p role="alert" className="card mb-3 text-sm font-bold text-koba-gold">
          {q.error}
        </p>
      ) : null}
      {q.pass === "welcome" ? (
        <p role="status" className="card mb-3 text-sm">
          {pass.active ? "Your Astro pass is on. Your next check-in gets double points and this week's extra spin." : "Payment received. Your pass turns on in a moment; refresh if it doesn't."}
        </p>
      ) : null}
      {q.pass === "cancelled" ? <p className="card mb-3 text-sm">Checkout cancelled. Nothing was charged.</p> : null}
      {q.pass === "cancelling" ? <p className="card mb-3 text-sm">Done. Your pass won&apos;t renew, and stays on until the paid month ends.</p> : null}
      {q.pass === "renewing" ? <p className="card mb-3 text-sm">Done. Your pass will keep renewing every month.</p> : null}

      <AstroBoard initial={astro} name={name} avatar={s.avatar} creatorLooks={creatorLooks} />

      <section id="pass" className="card mt-6 scroll-mt-20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold uppercase">Astro pass</h2>
          <span className="font-display font-bold text-koba-gold">{usd(ASTRO_PASS_PRICE_CENTS)} / month</span>
        </div>
        <ul className="space-y-1.5 text-sm text-soft">
          {ASTRO_PASS_PERKS.map((p) => (
            <li key={p} className="flex items-center gap-2">
              <PrizeIcon name="star" size={16} />
              {p}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">Every other look stays free to win by checking in. The pass works in the KOBA app and on the site.</p>
        {pass.active ? (
          <div className="space-y-2">
            <p className="text-sm">
              {pass.pastDue ? "Your last payment didn't go through, so Stripe will try your card again. " : ""}
              {pass.renews ? `Renews on ${day(pass.until!)}.` : `On until ${day(pass.until!)}, then it stops.`}
            </p>
            <form action={passRenewalAction.bind(null, !pass.renews)}>
              <PendingButton pending="Saving…" className={pass.renews ? "btn-ghost min-h-11 px-4" : "btn-go min-h-11 px-4"}>{pass.renews ? "Cancel renewal" : "Keep my pass"}</PendingButton>
            </form>
          </div>
        ) : sales.ok ? (
          <form action={startPassAction}>
            <PendingButton pending="Opening checkout…" className="btn-go min-h-11 px-5">Get the Astro pass</PendingButton>
          </form>
        ) : (
          <p className="text-sm text-soft">{sales.reason}</p>
        )}
        <p className="text-xs text-muted">Paid in real money through Stripe. KOBA coins can&apos;t be used for Astro. Cancel any time: the pass stays on until the paid month ends.</p>
      </section>
    </PublicShell>
  );
}
