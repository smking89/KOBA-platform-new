const REASON: Record<string, string> = { purchase: "Bought coins", staff_grant: "Added by KOBA", boost: "KOBA Boost", ad: "KOBA Ads", reversal: "Reversed by KOBA" };

export interface CoinEntryRow {
  id: string;
  amount: number;
  balanceAfter: number;
  reason: string;
  createdAt: Date;
}

/** The coin history list, shared by the wallet and the staff page. */
export function CoinHistory({ rows, action }: { rows: CoinEntryRow[]; action?: (row: CoinEntryRow) => React.ReactNode }) {
  if (!rows.length) return <p className="text-sm text-muted">No coin activity yet.</p>;
  return (
    <ul className="divide-y divide-white/10">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
          <div className="min-w-0 flex-1">
            <p className="font-display font-bold">{REASON[r.reason] ?? r.reason}</p>
            <p className="text-xs text-muted">
              {r.createdAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} · balance {r.balanceAfter.toLocaleString("en-US")}
            </p>
          </div>
          <span className={`stat-value text-lg tabular-nums ${r.amount > 0 ? "text-koba-green" : "text-white"}`}>
            {r.amount > 0 ? "+" : ""}
            {r.amount.toLocaleString("en-US")}
          </span>
          {action ? <div className="w-full">{action(r)}</div> : null}
        </li>
      ))}
    </ul>
  );
}
