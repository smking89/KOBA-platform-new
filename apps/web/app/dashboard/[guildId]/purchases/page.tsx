import { prisma } from "@kobabot/core";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Empty, PageHeader } from "@/components/Form";
import { formatAmount, timeAgo } from "@/lib/format";
import { refund, retryDelivery } from "../actions";

export const metadata = { title: "Sales" };

const STATUS: Record<string, { label: string; cls: string }> = {
  IN_BAG: { label: "In bag", cls: "bg-neutral-700" },
  QUEUED: { label: "Delivering", cls: "bg-yellow-700" },
  DELIVERED: { label: "Delivered", cls: "bg-green-800" },
  FAILED: { label: "Failed", cls: "bg-koba-red" },
  REFUNDED: { label: "Refunded", cls: "bg-neutral-800 text-muted" },
};

export default async function Purchases({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const [purchases, currencies, links] = await Promise.all([
    prisma.purchase.findMany({
      where: { guildId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { shopItem: { select: { name: true } }, server: { select: { name: true } } },
    }),
    prisma.currency.findMany({ where: { guildId } }),
    prisma.playerLink.findMany({ where: { guildId } }),
  ]);
  const cur = new Map(currencies.map((c) => [c.id, c]));
  const tag = new Map(links.map((l) => [l.discordId, l.gamertag]));

  return (
    <>
      <PageHeader title="Sales" subtitle="The last 100 purchases. Refund or retry from here." />
      {purchases.length === 0 ? <Empty>No sales yet.</Empty> : null}
      <ul className="space-y-2">
        {purchases.map((p) => {
          const c = cur.get(p.currencyId);
          const st = STATUS[p.status]!;
          return (
            <li key={p.id} className="card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.shopItem.name}</p>
                  <p className="text-xs text-muted">
                    {tag.get(p.discordId) ?? `Discord ${p.discordId}`} · {c?.emoji} {formatAmount(p.price)} {c?.name} · {timeAgo(p.createdAt)}
                    {p.server ? ` · ${p.server.name}` : ""}
                  </p>
                  {p.error ? <p className="mt-1 text-xs text-koba-red">{p.error}</p> : null}
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${st.cls}`}>{st.label}</span>
              </div>
              {p.status !== "REFUNDED" ? (
                <div className="mt-3 flex gap-2">
                  {p.status === "FAILED" ? (
                    <form action={retryDelivery.bind(null, guildId, p.id)} className="flex-1">
                      <button className="btn-ghost w-full text-sm">Retry</button>
                    </form>
                  ) : null}
                  <form action={refund.bind(null, guildId, p.id)} className="flex-1">
                    <ConfirmButton message="Refund this purchase? The money goes back to the player." className="btn-ghost w-full text-sm">
                      Refund
                    </ConfirmButton>
                  </form>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
