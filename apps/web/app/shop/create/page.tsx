import Link from "next/link";
import { CREATOR_FEE_BPS, CREATOR_PRICE, CREATOR_RULES, CREATOR_SPECS, creatorEarnings, myCosmetics, prisma } from "@kobabot/core";
import { PendingButton } from "@/components/PendingButton";
import { PublicShell } from "@/components/PublicShell";
import { requireSession } from "@/lib/session";
import { submitCosmeticAction, withdrawCosmeticAction } from "../actions";
import { CreatorPreview } from "../ShopCard";

export const metadata = { title: "Sell cosmetics" };

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const STATUS: Record<string, string> = { review: "Waiting for review", live: "On sale", rejected: "Not approved" };

/** KOBA creators: upload avatar decorations and card backgrounds for the shop, see reviews and earnings. */
export default async function CreatePage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; removed?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/shop/create");
  const [mine, earnings, seller] = await Promise.all([myCosmetics(s.userId), creatorEarnings(s.userId), prisma.marketSeller.findUnique({ where: { id: s.userId } })]);
  const canBePaid = !!seller?.stripeAccountId && seller.payoutsEnabled;

  return (
    <PublicShell active="/shop">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase">Sell cosmetics</h1>
          <p className="text-sm text-soft">Make avatar decorations and card backgrounds for KOBA players. Staff check each one, then it goes on sale in the shop.</p>
        </div>
        <Link href="/shop#creators" className="btn-ghost min-h-11 px-4">
          Back to the shop
        </Link>
      </div>

      {q.error ? (
        <p role="alert" className="card mb-3 text-sm font-bold text-koba-gold">
          {q.error}
        </p>
      ) : null}
      {q.saved ? <p role="status" className="card mb-3 text-sm">Uploaded. Staff will review it soon; you&apos;ll see the result here.</p> : null}
      {q.removed ? <p role="status" className="card mb-3 text-sm">Taken off sale. Players who bought it keep it.</p> : null}

      <section className="card mb-4 space-y-2">
        <h2 className="font-display text-lg font-bold uppercase">Getting paid</h2>
        {canBePaid ? (
          <p className="text-sm text-soft">Your Stripe account is ready. Each sale is paid to it by Stripe transfer.</p>
        ) : (
          <p className="text-sm text-soft">
            Set up payouts first: your looks can be uploaded and reviewed now, but they can only be bought once Stripe can pay you.{" "}
            <Link href="/market/sell" className="font-bold text-koba-gold underline">
              Set up payouts
            </Link>
          </p>
        )}
        <p className="text-xs text-muted">
          KOBA keeps {CREATOR_FEE_BPS.verified / 100}% of each sale from verified creators and {CREATOR_FEE_BPS.unverified / 100}% from everyone else. You&apos;ve sold {earnings.sales}, earning {usd(earnings.earnedCents)}
          {earnings.pendingCents ? ` (${usd(earnings.pendingCents)} on its way)` : ""}.
        </p>
      </section>

      <section className="card mb-4 space-y-3">
        <h2 className="font-display text-lg font-bold uppercase">Upload a look</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {Object.entries(CREATOR_SPECS).map(([k, spec]) => (
            <div key={k} className="rounded-[14px] border border-white/10 p-3 text-sm">
              <p className="font-display font-bold text-white">{spec.label}</p>
              <p className="text-xs text-muted">{spec.size}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-soft">
                {spec.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <form action={submitCosmeticAction} className="grid gap-3">
          <label className="grid gap-1 text-sm">
            <span className="stat-label">Kind</span>
            <select name="kind" className="field min-h-11" defaultValue="decoration">
              {Object.entries(CREATOR_SPECS).map(([k, spec]) => (
                <option key={k} value={k}>
                  {spec.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span className="stat-label">Name</span>
            <input name="name" required minLength={3} maxLength={40} className="field min-h-11" placeholder="Rusty halo" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="stat-label">Description (optional)</span>
            <input name="description" maxLength={200} className="field min-h-11" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="stat-label">
              Price in USD ({usd(CREATOR_PRICE.minCents)} to {usd(CREATOR_PRICE.maxCents)})
            </span>
            <input name="price" type="number" required min={CREATOR_PRICE.minCents / 100} max={CREATOR_PRICE.maxCents / 100} step="0.01" defaultValue="2.99" className="field min-h-11" />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="stat-label">Picture</span>
            <input name="image" type="file" required accept="image/png,image/gif,image/webp,image/jpeg" className="field min-h-11 py-2" />
          </label>
          <div className="rounded-[14px] border border-white/10 p-3 text-xs text-soft">
            <p className="mb-1 font-display text-sm font-bold text-white">Creator rules</p>
            <ul className="list-disc space-y-0.5 pl-4">
              {CREATOR_RULES.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="rules" required className="size-5" /> I made this myself and it follows the creator rules.
          </label>
          <PendingButton pending="Uploading…" className="btn-go min-h-11 px-5">
            Upload for review
          </PendingButton>
        </form>
      </section>

      <h2 className="mb-3 font-display text-lg font-bold uppercase">Your looks</h2>
      {mine.length ? (
        <div className="grid gap-5 sm:grid-cols-2">
          {mine.map((c) => (
            <article key={c.id} className="space-y-2 rounded-[22px] border border-white/10 bg-[#0b1638]/70 p-3">
              <CreatorPreview kind={c.kind} image={`/api/cosmetics/${c.id}/image`} name={s.username} avatar={s.avatar} />
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <p className="font-display font-bold text-white">{c.name}</p>
                  <p className="text-xs text-muted">
                    {CREATOR_SPECS[c.kind as keyof typeof CREATOR_SPECS]?.label} · {usd(c.priceCents)} · {c.sales} sold
                  </p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${c.status === "live" ? "bg-emerald-600 text-white" : c.status === "rejected" ? "bg-koba-red text-white" : "bg-white/10 text-soft"}`}>{STATUS[c.status] ?? c.status}</span>
              </div>
              {c.status === "rejected" && c.reviewNote ? <p className="px-1 text-xs text-koba-gold">Staff: {c.reviewNote}</p> : null}
              <form action={withdrawCosmeticAction.bind(null, c.id)} className="px-1">
                <PendingButton pending="Removing…" className="btn-ghost min-h-10 px-3 text-sm">
                  {c.status === "live" ? "Take off sale" : "Delete"}
                </PendingButton>
              </form>
            </article>
          ))}
        </div>
      ) : (
        <p className="card text-sm text-soft">Nothing yet. Your uploads show here with their review status.</p>
      )}
    </PublicShell>
  );
}
