import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { ClearCart } from "@/components/market/ClearCart";

const TEXT: Record<string, string> = {
  pending: "Waiting for Stripe to confirm the payment. Refresh this page in a moment.",
  paid: "Paid. Delivering: be in game on the server.",
  delivered: "Delivered. Check your inventory in game.",
  refunded: "Couldn't be delivered, so this kit was refunded.",
  failed: "Something went wrong. Contact the seller.",
};

export const metadata = { title: "Your order · KOBA marketplace", robots: { index: false } };

export default async function Checkout({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const c = await prisma.marketCheckout.findUnique({ where: { id }, include: { orders: { include: { listing: { select: { title: true, id: true } } } } } });
  if (!c) notFound();
  return (
    <PublicShell active="/market">
      {from === "cart" ? <ClearCart ids={c.orders.map((o) => o.listingId)} /> : null}
      <section className="card mx-auto max-w-md space-y-3">
        <h1 className="font-display text-xl font-bold">Your order</h1>
        <p className="text-xs text-muted">For {c.gamertag}. Kits are delivered one by one; KOBA keeps trying for about an hour while you're offline.</p>
        <ul className="grid gap-2">
          {c.orders.map((o) => {
            const s = c.status === "pending" ? "pending" : o.status;
            return (
              <li key={o.id} className="flex items-start gap-3">
                <Icon name={s === "delivered" ? "check" : s === "refunded" ? "reset" : "clock"} size={22} className={s === "delivered" ? "text-koba-green" : undefined} />
                <div>
                  <Link href={`/market/${o.listing.id}`} className="font-bold">
                    {o.listing.title}
                  </Link>
                  <p className="text-sm text-soft">{TEXT[s] ?? TEXT.failed}</p>
                </div>
              </li>
            );
          })}
        </ul>
        <Link href="/market" className="btn-ghost w-full">
          Back to the marketplace
        </Link>
      </section>
    </PublicShell>
  );
}
