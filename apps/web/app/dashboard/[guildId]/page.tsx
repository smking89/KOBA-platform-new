import Link from "next/link";
import { Icon } from "@/components/Icon";
import { prisma } from "@kobabot/core";
import { PageHeader } from "@/components/Form";

export default async function Overview({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const since = new Date(Date.now() - 86_400_000);
  const [servers, currencies, shops, items, links, salesToday, failed] = await Promise.all([
    prisma.gameServer.count({ where: { guildId } }),
    prisma.currency.count({ where: { guildId, archived: false } }),
    prisma.shop.count({ where: { guildId } }),
    prisma.shopItem.count({ where: { shop: { guildId } } }),
    prisma.playerLink.count({ where: { guildId } }),
    prisma.purchase.count({ where: { guildId, createdAt: { gte: since }, status: { not: "REFUNDED" } } }),
    prisma.purchase.count({ where: { guildId, status: "FAILED" } }),
  ]);

  const steps = [
    { done: servers > 0, label: "Connect your game server", href: "/servers" },
    { done: currencies > 0, label: "Create a currency", href: "/currencies" },
    { done: shops > 0, label: "Create a shop", href: "/shops" },
    { done: items > 0, label: "Add items to your shop", href: "/shops" },
  ];
  const stats = [
    { label: "Sales today", value: salesToday },
    { label: "Linked players", value: links },
    { label: "Shops", value: shops },
    { label: "Currencies", value: currencies },
  ];

  return (
    <>
      <PageHeader title="Overview" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card">
            <p className="text-xs uppercase tracking-wider text-muted">{s.label}</p>
            <p className="mt-1 font-display text-3xl">{s.value}</p>
          </div>
        ))}
      </div>

      {failed > 0 ? (
        <Link href={`/dashboard/${guildId}/purchases`} className="card mt-4 block border-koba-red">
          <span className="flex items-center gap-3">
            <Icon name="warning" active size={22} className="shrink-0 text-koba-red" />
            {failed} deliver{failed === 1 ? "y" : "ies"} failed. Tap to retry or refund.
          </span>
        </Link>
      ) : null}

      <section className="card mt-4">
        <h2 className="font-bold">Setup</h2>
        <ol className="mt-3 space-y-2">
          {steps.map((s, i) => (
            <li key={s.label}>
              <Link href={`/dashboard/${guildId}${s.href}`} className="flex min-h-11 items-center gap-3 rounded-lg bg-surface-2 px-3">
                <span className={`grid size-6 place-items-center rounded-full text-xs font-bold ${s.done ? "bg-koba-red" : "border border-line"}`}>
                  {s.done ? <Icon name="check" size={14} /> : i + 1}
                </span>
                <span className={s.done ? "text-muted line-through" : ""}>{s.label}</span>
              </Link>
            </li>
          ))}
          <li className="flex min-h-11 items-center gap-3 rounded-lg bg-surface-2 px-3 text-sm">
            <span className="grid size-6 place-items-center rounded-full border border-line text-xs font-bold">5</span>
            <span>
              In Discord, run <code className="text-koba-red">/panel player</code> and <code className="text-koba-red">/panel shop</code> in the
              channels you want.
            </span>
          </li>
        </ol>
      </section>
    </>
  );
}
