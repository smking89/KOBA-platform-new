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
    prisma.shop.count({ where: { guildId, system: false } }),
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
      {/* Score card, like the player card in the koba.games app: two big numbers, then a strip of smaller ones. */}
      <section className="card p-0 md:p-0">
        <div className="grid grid-cols-[1fr_1px_1fr] items-center px-4 pt-5 pb-4">
          <div className="text-center">
            <p className="stat-label">Sales today</p>
            <p className="stat-value mt-0.5 text-koba-gold">{salesToday.toLocaleString("en-US")}</p>
          </div>
          <span className="my-1.5 self-stretch bg-white/18" />
          <div className="text-center">
            <p className="stat-label">Linked players</p>
            <p className="stat-value mt-0.5">{links.toLocaleString("en-US")}</p>
          </div>
        </div>
        <dl className="mx-4 mb-4 grid grid-cols-3 rounded-2xl bg-[#0d1433]/70 py-3 text-center">
          {stats.slice(2).concat({ label: "Items", value: items }).map((s) => (
            <div key={s.label}>
              <dt className="text-xs text-muted">{s.label}</dt>
              <dd className="mt-0.5 text-lg font-bold tabular-nums">{s.value.toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
      </section>

      {failed > 0 ? (
        <Link href={`/dashboard/${guildId}/purchases`} className="card mt-4 block border-koba-red">
          <span className="flex items-center gap-3">
            <Icon name="warning" size={22} className="shrink-0" />
            {failed} deliver{failed === 1 ? "y" : "ies"} failed. Tap to retry or refund.
          </span>
        </Link>
      ) : null}

      <section className="card mt-4">
        <h2 className="font-display text-lg font-bold title-shadow">Setup</h2>
        <ol className="mt-2 divide-y divide-line">
          {steps.map((s, i) => (
            <li key={s.label}>
              <Link href={`/dashboard/${guildId}${s.href}`} className="row-item">
                {s.done ? (
                  <span className="grid size-8 shrink-0 place-items-center text-koba-green">
                    <Icon name="check" size={22} />
                  </span>
                ) : (
                  <Step n={i + 1} />
                )}
                <span className={`flex-1 ${s.done ? "text-muted line-through" : ""}`}>{s.label}</span>
                <Icon name="next" size={18} className="text-muted" />
              </Link>
            </li>
          ))}
          <li className="row-item text-sm">
            <Step n={5} />
            <span>
              In Discord, run <code className="font-bold text-koba-gold">/panel player</code> and <code className="font-bold text-koba-gold">/panel shop</code> in the
              channels you want.
            </span>
          </li>
        </ol>
      </section>
    </>
  );
}

/** Gold numbered coin, like the steps on koba.games. */
function Step({ n }: { n: number }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-linear-to-b from-[#ffe17a] to-[#f0a10f] font-big text-base text-[#3b1d00] shadow-[0_3px_0_#9a6200]">
      {n}
    </span>
  );
}
