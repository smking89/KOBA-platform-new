import { notFound } from "next/navigation";
import { CREATOR_RULES, CREATOR_SPECS, isDevStaff, liveCosmetics, prisma, reviewQueue } from "@kobabot/core";
import { PendingButton } from "@/components/PendingButton";
import { PublicShell } from "@/components/PublicShell";
import { requireSession } from "@/lib/session";
import { reviewCosmeticAction } from "../actions";
import { CreatorPreview } from "../ShopCard";

export const metadata = { title: "Review cosmetics" };

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** KOBA staff: approve or reject creator cosmetics before they go on sale, and take down live ones. */
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/shop/review");
  if (!isDevStaff(s.userId)) notFound();
  const [queue, live] = await Promise.all([reviewQueue(), liveCosmetics(60)]);
  const makers = new Map((await prisma.marketSeller.findMany({ where: { id: { in: [...new Set([...queue, ...live].map((c) => c.creatorId))] } }, select: { id: true, handle: true } })).map((m) => [m.id, m.handle]));

  const item = (c: (typeof queue)[number], isLive: boolean) => (
    <article key={c.id} className="space-y-2 rounded-[22px] border border-white/10 bg-[#0b1638]/70 p-3">
      <CreatorPreview kind={c.kind} image={`/api/cosmetics/${c.id}/image`} name="Preview" avatar={null} />
      <div className="px-1">
        <p className="font-display font-bold text-white">{c.name}</p>
        <p className="text-xs text-muted">
          {CREATOR_SPECS[c.kind as keyof typeof CREATOR_SPECS]?.label} by @{makers.get(c.creatorId) ?? c.creatorId} · {usd(c.priceCents)}
          {c.animated ? " · animated" : ""}
          {c.description ? ` · ${c.description}` : ""}
        </p>
      </div>
      <form action={reviewCosmeticAction.bind(null, c.id)} className="grid gap-2 px-1">
        <input name="note" maxLength={300} className="field min-h-10" placeholder={isLive ? "Why it's coming down" : "Note for the creator (needed to reject)"} />
        <div className="flex flex-wrap gap-2">
          {isLive ? null : (
            <PendingButton name="decision" value="live" pending="Saving…" className="btn-go min-h-10 px-3 text-sm">
              Approve
            </PendingButton>
          )}
          {isLive ? null : (
            <PendingButton name="decision" value="rejected" pending="Saving…" className="btn-ghost min-h-10 px-3 text-sm">
              Reject
            </PendingButton>
          )}
          <PendingButton name="decision" value="removed" pending="Saving…" className="btn-ghost min-h-10 px-3 text-sm">
            Take down
          </PendingButton>
        </div>
      </form>
    </article>
  );

  return (
    <PublicShell active="/shop">
      <h1 className="mb-1 font-display text-2xl font-bold uppercase">Review cosmetics</h1>
      <p className="mb-4 text-sm text-soft">Approve only looks that follow every creator rule.</p>
      <ul className="card mb-4 list-disc space-y-0.5 pl-8 text-xs text-soft">
        {CREATOR_RULES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {q.error ? (
        <p role="alert" className="card mb-3 text-sm font-bold text-koba-gold">
          {q.error}
        </p>
      ) : null}
      {q.done ? <p role="status" className="card mb-3 text-sm">Saved.</p> : null}
      <h2 className="mb-3 font-display text-lg font-bold uppercase">Waiting ({queue.length})</h2>
      {queue.length ? <div className="mb-8 grid gap-5 sm:grid-cols-2">{queue.map((c) => item(c, false))}</div> : <p className="card mb-8 text-sm text-soft">Nothing waiting.</p>}
      <h2 className="mb-3 font-display text-lg font-bold uppercase">On sale</h2>
      {live.length ? <div className="grid gap-5 sm:grid-cols-2">{live.map((c) => item(c, true))}</div> : <p className="card text-sm text-soft">Nothing on sale yet.</p>}
    </PublicShell>
  );
}
