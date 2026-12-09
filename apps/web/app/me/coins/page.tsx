import Link from "next/link";
import { KOBA_COIN_TERMS, coinPurchase, coinSalesReady, isDevStaff, kobaCoinBalance, kobaCoinHistory, kobaCoinSettings } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { requireSession } from "@/lib/session";
import { buyCoinsAction } from "./actions";
import { CoinHistory } from "./history";

export const metadata = { title: "KOBA coins" };

const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const n = (v: number) => v.toLocaleString("en-US");

/** Your KOBA coins: balance, coin packs, and every coin in and out. */
export default async function Coins({ searchParams }: { searchParams: Promise<{ bought?: string; cancelled?: string; error?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/me/coins");
  const [balance, history, settings, bought] = await Promise.all([
    kobaCoinBalance(s.userId),
    kobaCoinHistory(s.userId, 50),
    kobaCoinSettings(),
    q.bought ? coinPurchase(s.userId, q.bought) : Promise.resolve(null),
  ]);
  const sales = coinSalesReady();
  // 100 coins = $1: the bonus is what a pack gives over that.
  const bonus = (coins: number, cents: number) => Math.round((coins / cents - 1) * 100);
  return (
    <PublicShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold uppercase">KOBA coins</h1>
        {isDevStaff(s.userId) ? (
          <Link href="/me/coins/staff" className="btn-ghost min-h-11 px-4">
            Staff
          </Link>
        ) : null}
      </div>

      {q.error ? (
        <p role="alert" className="card mb-3 text-sm font-bold text-koba-gold">
          {q.error}
        </p>
      ) : null}
      {q.cancelled ? <p className="card mb-3 text-sm">Checkout cancelled. Nothing was charged.</p> : null}
      {bought ? (
        <p role="status" className="card mb-3 text-sm">
          {bought.status === "paid" ? `${n(bought.coins)} KOBA coins added. Thanks!` : `Payment received. Your ${n(bought.coins)} coins will appear in a moment; refresh if they don't.`}
        </p>
      ) : null}

      <section className="card mb-4 text-center">
        <p className="text-xs tracking-[0.14em] text-muted uppercase">Your balance</p>
        <p className="kb-big mt-1 text-6xl" data-text={n(balance)}>
          {n(balance)}
        </p>
        <p className="mt-1 text-sm text-soft">KOBA coins · for KOBA ads and boosts</p>
      </section>

      <h2 className="mb-2 font-display text-lg font-bold uppercase">Buy coins</h2>
      {sales.ok ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {settings.packs.map((p, i) => (
            <form key={i} action={buyCoinsAction.bind(null, i)} className="card flex flex-col gap-3 text-center">
              <p className="stat-value text-3xl">{n(p.coins)}</p>
              <p className="-mt-2 text-xs text-muted uppercase">coins</p>
              {bonus(p.coins, p.priceCents) > 0 ? <p className="text-xs font-bold text-koba-gold">+{bonus(p.coins, p.priceCents)}% bonus</p> : <p className="text-xs text-muted">100 coins = $1</p>}
              <label className="flex items-start gap-2 text-left text-xs text-soft">
                <input type="checkbox" name="agree" required className="mt-0.5 size-4 shrink-0 accent-koba-green" />I understand coins are non-refundable and have no cash value.
              </label>
              <button className="btn-go">Buy for {usd(p.priceCents)}</button>
            </form>
          ))}
        </div>
      ) : (
        <p className="card text-sm text-soft">{sales.reason}</p>
      )}
      <p className="mt-3 text-xs text-muted">{KOBA_COIN_TERMS} Payments are handled by Stripe.</p>

      <h2 className="mt-6 mb-2 font-display text-lg font-bold uppercase">History</h2>
      <section className="card">
        <CoinHistory rows={history} />
      </section>
    </PublicShell>
  );
}
