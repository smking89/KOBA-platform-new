import Link from "next/link";
import { Icon } from "@/components/Icon";
import { prisma } from "@kobabot/core";
import { Empty, Field, PageHeader } from "@/components/Form";
import { createShop } from "../actions";

export const metadata = { title: "Shops" };

export default async function Shops({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  const shops = await prisma.shop.findMany({
    where: { guildId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { items: true } } },
  });
  return (
    <>
      <PageHeader title="Shops" subtitle="Each shop has its own items, prices, roles and channel." />
      <div className="space-y-3">
        {shops.length === 0 ? <Empty>No shops yet. Create your first one below.</Empty> : null}
        <ul className="grid gap-3 sm:grid-cols-2">
          {shops.map((s) => (
            <li key={s.id}>
              <Link href={`/dashboard/${guildId}/shops/${s.id}`} className="card flex items-center gap-3 hover:border-koba-red">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-koba-red/15 text-koba-red">
                  <Icon name="shops" active size={26} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.name}</span>
                  <span className="text-xs text-muted">
                    {s._count.items} item{s._count.items === 1 ? "" : "s"} · {s.enabled ? "Open" : "Closed"}
                    {s.allowedRoleIds.length ? " · Role locked" : ""}
                  </span>
                </span>
                <Icon name="next" size={20} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        <form action={createShop.bind(null, guildId)} className="card flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="w-20">
            <Field label="Discord emoji">
              <input name="emoji" maxLength={8} placeholder="Optional" className="field" />
            </Field>
          </div>
          <div className="flex-1">
            <Field label="New shop name">
              <input name="name" required maxLength={60} placeholder="VIP Shop" className="field" />
            </Field>
          </div>
          <button className="btn-primary">Create shop</button>
        </form>
      </div>
    </>
  );
}
