import Link from "next/link";
import { Icon } from "@/components/Icon";
import { notFound } from "next/navigation";
import { getItem, prisma } from "@kobabot/core";
import { ItemImage } from "@/components/ItemImage";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { getGuildRoles, getTextChannels } from "@/lib/discord";
import { formatAmount } from "@/lib/format";
import { addCategory, deleteCategory, deleteShop, updateShop } from "../../actions";
import { Select } from "@/components/Select";

export default async function ShopPage({ params, searchParams }: { params: Promise<{ guildId: string; shopId: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { guildId, shopId } = await params;
  const { saved } = await searchParams;
  const shop = await prisma.shop.findFirst({
    where: { id: shopId, guildId, system: false },
    include: {
      categories: { orderBy: { sortOrder: "asc" } },
      items: {
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { prices: { include: { currency: true } }, category: true, gameItems: { take: 1 } },
      },
    },
  });
  if (!shop) notFound();
  const [roles, channels, servers] = await Promise.all([
    getGuildRoles(guildId),
    getTextChannels(guildId),
    prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" } }),
  ]);
  const base = `/dashboard/${guildId}/shops/${shop.id}`;

  return (
    <>
      <Link href={`/dashboard/${guildId}/shops`} className="inline-flex items-center gap-1 text-sm text-muted">
        <Icon name="back" size={16} /> All shops
      </Link>
      <PageHeader
        title={shop.name}
        action={
          <Link href={`${base}/items/new`} className="btn-primary">
            <Icon name="plus" size={20} /> Add item
          </Link>
        }
      />

      <section className="space-y-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Items</h2>
        {shop.items.length === 0 ? <div className="card text-sm text-muted">No items yet. Tap “Add item”.</div> : null}
        {shop.items.map((item) => (
          <Link key={item.id} href={`${base}/items/${item.id}`} className="card flex items-center gap-3 hover:border-white/60">
            <ItemImage
              shortname={item.imageUrl ? undefined : item.gameItems[0]?.shortname}
              category={getItem(item.gameItems[0]?.shortname ?? "")?.category}
              iconUrl={item.imageUrl}
              size="lg"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">
                {item.name} {!item.enabled ? <span className="text-xs text-muted">(hidden)</span> : null}
              </span>
              <span className="block truncate text-xs text-muted">
                {item.prices.map((p) => `${formatAmount(p.amount)} ${p.currency.name}`).join(" or ") || "No price"}
                {item.category ? ` · ${item.category.name}` : ""}
                {item.stock != null ? ` · ${item.stock} left` : ""}
              </span>
            </span>
            <Icon name="next" size={20} className="shrink-0 text-muted" />
          </Link>
        ))}
      </section>

      <section className="card mt-6">
        <h2 className="font-bold">Categories</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {shop.categories.map((c) => (
            <li key={c.id} className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2 py-1 pr-1 pl-3 text-sm">
              <Icon name="tag" size={16} className="text-white" />
              {c.name}
              <form action={deleteCategory.bind(null, guildId, shop.id, c.id)}>
                <button aria-label={`Delete ${c.name}`} className="grid size-8 place-items-center rounded-full hover:text-koba-red">
                  <Icon name="close" size={16} />
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addCategory.bind(null, guildId, shop.id)} className="mt-3 flex gap-2">
          <input name="emoji" maxLength={8} placeholder="Optional" className="field w-24" aria-label="Discord emoji (optional)" title="Optional emoji shown in Discord" />
          <input name="name" required maxLength={40} placeholder="Weapons" className="field flex-1" aria-label="Category name" />
          <button className="btn-ghost">Add</button>
        </form>
      </section>

      <form id="settings" action={updateShop.bind(null, guildId, shop.id)} className="card mt-6 grid scroll-mt-20 gap-4 sm:grid-cols-2">
        <h2 className="font-bold sm:col-span-2">Shop settings</h2>
        {saved ? (
          <p role="status" className="flex items-center gap-2 text-sm font-bold sm:col-span-2">
            <Icon name="check" size={18} /> Saved.
          </p>
        ) : (
          <p className="text-xs text-muted sm:col-span-2">Changes here apply when you press Save shop at the bottom.</p>
        )}
        <Field label="Name">
          <input name="name" defaultValue={shop.name} maxLength={60} className="field" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Discord emoji">
            <input name="emoji" defaultValue={shop.emoji} maxLength={8} className="field" />
          </Field>
          <Field label="Color">
            <input name="color" type="color" defaultValue={shop.color} className="field h-11 p-1" />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Description">
            <textarea name="description" defaultValue={shop.description} maxLength={500} rows={2} className="field" />
          </Field>
        </div>
        <Field label="Who can use it" hint="Pick none for everyone. Hold Ctrl/Cmd to pick several on desktop.">
          <select name="allowedRoleIds" multiple defaultValue={shop.allowedRoleIds} className="field h-32">
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                @{r.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Purchase log channel" hint={channels.length === 0 ? "KOBAbot can't see any channels in this server. Check it has View Channels, then reload." : "Every purchase from this shop is posted there."}>
          <Select name="logChannelId" defaultValue={shop.logChannelId ?? ""} className="field">
            <option value="">No log</option>
            {channels.map((c) => (
              <option key={c.id} value={c.id}>
                #{c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Deliver to" hint="Lock this shop to one server, or let players pick when they claim.">
          <Select name="serverId" defaultValue={shop.serverId ?? ""} className="field">
            <option value="">Player picks</option>
            {servers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="space-y-2">
          <Toggle name="autoDeliver" label="Deliver right away (skip the bag)" defaultChecked={shop.autoDeliver} />
          <Toggle name="enabled" label="Shop is open" defaultChecked={shop.enabled} />
        </div>
        <button className="btn-primary sm:col-span-2">Save shop</button>
      </form>

      <form action={deleteShop.bind(null, guildId, shop.id)} className="mt-4">
        <ConfirmButton message={`Delete ${shop.name} and all its items?`} className="btn-ghost w-full text-koba-red">
          Delete this shop
        </ConfirmButton>
      </form>
    </>
  );
}
