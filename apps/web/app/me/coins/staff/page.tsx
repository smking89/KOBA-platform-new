import { notFound } from "next/navigation";
import { isDevStaff, kobaCoinBalance, kobaCoinHistory, kobaCoinTotals, prisma } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { requireSession } from "@/lib/session";
import { grantCoinsAction, reverseCoinsAction } from "../actions";
import { CoinHistory } from "../history";

export const metadata = { title: "KOBA coins: staff" };
const n = (v: number) => v.toLocaleString("en-US");

/** KOBA staff only: totals, look up a player, add coins, reverse a wrong entry. Every action is logged. */
export default async function CoinStaff({ searchParams }: { searchParams: Promise<{ user?: string; error?: string; saved?: string }> }) {
  const s = await requireSession("/me/coins/staff");
  if (!isDevStaff(s.userId)) notFound();
  const q = await searchParams;
  const user = q.user?.trim().slice(0, 40) || null;
  const [totals, balance, history, audit] = await Promise.all([
    kobaCoinTotals(),
    user ? kobaCoinBalance(user) : Promise.resolve(0),
    user ? kobaCoinHistory(user, 100) : Promise.resolve([]),
    prisma.devAudit.findMany({ where: { action: { startsWith: "koba_coins." } }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  return (
    <PublicShell>
      <h1 className="mb-4 font-display text-2xl font-bold uppercase">KOBA coins · staff</h1>
      {q.error ? (
        <p role="alert" className="card mb-3 text-sm font-bold text-koba-gold">
          {q.error}
        </p>
      ) : null}
      {q.saved ? <p className="card mb-3 text-sm">Done. It's in the audit log.</p> : null}

      <section className="mb-4 grid grid-cols-3 gap-2 text-center">
        {[
          ["Issued", totals.issued],
          ["Spent", totals.spent],
          ["Outstanding", totals.outstanding],
        ].map(([label, v]) => (
          <div key={label} className="card">
            <p className="text-[11px] tracking-[0.1em] text-muted uppercase">{label}</p>
            <p className="stat-value text-xl">{n(v as number)}</p>
          </div>
        ))}
      </section>

      <form className="card mb-4 flex gap-2">
        <input name="user" defaultValue={user ?? ""} placeholder="Player's Discord id" className="field flex-1" aria-label="Player's Discord id" />
        <button className="btn-ghost min-h-11 px-4">Look up</button>
      </form>

      {user ? (
        <>
          <section className="card mb-4">
            <p className="text-sm text-muted">
              {user} has <b className="text-white">{n(balance)}</b> coins.
            </p>
            <form action={grantCoinsAction} className="mt-3 grid gap-2 sm:grid-cols-[120px_minmax(0,1fr)_auto]">
              <input type="hidden" name="userId" value={user} />
              <input name="amount" type="number" min={1} max={1000000} required placeholder="Coins" className="field" aria-label="Coins to add" />
              <input name="note" required minLength={3} maxLength={300} placeholder="Why (support ticket, giveaway…)" className="field" aria-label="Why" />
              <button className="btn-go min-h-11 px-4">Add coins</button>
            </form>
          </section>
          <section className="card mb-4">
            <h2 className="mb-1 font-display font-bold uppercase">History</h2>
            <CoinHistory
              rows={history}
              action={(r) =>
                r.amount > 0 ? (
                  <form action={reverseCoinsAction.bind(null, r.id, user)} className="flex gap-2">
                    <input name="note" required minLength={3} maxLength={300} placeholder="Why reverse this" className="field min-w-0 flex-1 text-sm" aria-label="Why reverse this" />
                    <button className="btn-ghost min-h-10 px-3 text-sm">Reverse</button>
                  </form>
                ) : null
              }
            />
          </section>
        </>
      ) : null}

      <section className="card">
        <h2 className="mb-2 font-display font-bold uppercase">Recent staff actions</h2>
        <ul className="space-y-1 text-xs text-soft">
          {audit.map((a) => (
            <li key={a.id}>
              {a.createdAt.toLocaleString("en-US", { dateStyle: "short", timeStyle: "short" })} · {a.actorId} · {a.action.replace("koba_coins.", "")} · {JSON.stringify(a.details)}
            </li>
          ))}
        </ul>
      </section>
    </PublicShell>
  );
}
