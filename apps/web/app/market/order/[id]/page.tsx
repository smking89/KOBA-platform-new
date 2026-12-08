import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";

const TEXT: Record<string, string> = {
  pending: "Waiting for Stripe to confirm the payment. This page updates when you refresh it.",
  paid: "Paid. Delivering the kit: be in game on the server. KOBA keeps trying for about an hour.",
  delivered: "Delivered. Check your inventory in game.",
  refunded: "We couldn't deliver the kit, so you have been refunded.",
  failed: "Something went wrong. Contact the seller.",
};

export default async function Order({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = await prisma.marketOrder.findUnique({ where: { id }, include: { listing: { select: { title: true, id: true } } } });
  if (!o) notFound();
  return (
    <PublicShell active="/market">
      <section className="card mx-auto max-w-md space-y-3 text-center">
        <Icon name={o.status === "delivered" ? "check" : o.status === "refunded" ? "reset" : "clock"} size={40} className={o.status === "delivered" ? "mx-auto text-koba-green" : "mx-auto"} />
        <h1 className="font-display text-xl font-bold">{o.listing.title}</h1>
        <p className="text-sm text-soft">{TEXT[o.status] ?? TEXT.failed}</p>
        <p className="text-xs text-muted">For {o.gamertag}</p>
        <Link href="/market" className="btn-ghost">
          Back to the marketplace
        </Link>
      </section>
    </PublicShell>
  );
}
