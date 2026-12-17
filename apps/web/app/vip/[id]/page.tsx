import { notFound } from "next/navigation";
import { prisma } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";

export const metadata = { title: "VIP purchase" };

const TEXT: Record<string, string> = {
  pending: "Waiting for Stripe to confirm the payment. Refresh this page in a moment.",
  paid: "Paid. KOBAbot adds your role in Discord within a minute.",
  delivered: "Done. Your role is on in Discord.",
  cancelled: "This purchase was cancelled. You weren't charged. Press Buy in the VIP store to try again.",
  refunded: "This purchase was refunded to your card.",
  expired: "This VIP role has ended. Renew it in the server's VIP store.",
};

/** Where Stripe Checkout sends the buyer back to. Shows the purchase's state only, nothing about the buyer. */
export default async function VipPurchasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cancelled?: string }> }) {
  const { id } = await params;
  const { cancelled } = await searchParams;
  const p = await prisma.vipPurchase.findUnique({ where: { id }, select: { itemName: true, status: true } });
  if (!p) notFound();
  const text = p.status === "pending" && cancelled ? "Payment not finished. You weren't charged. Press Buy in the VIP store to try again." : (TEXT[p.status] ?? TEXT.pending);
  const done = p.status === "delivered" || p.status === "paid";
  return (
    <PublicShell>
      <section className="card mx-auto max-w-md space-y-3 text-center">
        <Icon name={done ? "check" : p.status === "pending" && !cancelled ? "clock" : "warning"} size={40} className={done ? "mx-auto text-koba-green" : "mx-auto"} />
        <h1 className="font-display text-xl font-bold">{p.itemName}</h1>
        <p className="text-sm text-soft">{text}</p>
        <p className="text-xs text-muted">Paid with Stripe straight to the server owner.</p>
      </section>
    </PublicShell>
  );
}
