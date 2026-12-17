import { formatPrice, getVipSettings, prisma, vipItems, type VipItem } from "@kobabot/core";
import { getGuildRoles } from "@/lib/discord";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { Select } from "@/components/Select";
import { deleteVipItemAction, refundVipAction, saveVipItemAction, saveVipSettingsAction } from "./actions";

export const metadata = { title: "VIP store" };

const SAVED: Record<string, string> = { settings: "Store saved.", item: "Item saved.", deleted: "Item deleted.", refunded: "Marked refunded. KOBAbot takes the role back within 10 minutes." };
type Role = { id: string; name: string };

export default async function VipPage({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { guildId } = await params;
  const { error, saved } = await searchParams;
  const [s, items, roles, sales] = await Promise.all([
    getVipSettings(guildId),
    vipItems(guildId, true),
    getGuildRoles(guildId).catch(() => [] as Role[]),
    prisma.vipPurchase.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  return (
    <>
      <PageHeader title="VIP store" subtitle="Sell VIP roles on your own payment page. Buyers get a private receipt channel with your pay link; staff check the payment and press Deliver." />
      {error ? <p className="card mb-3 border-koba-red text-sm">{error}</p> : null}
      {saved && SAVED[saved] ? <p className="card mb-3 text-sm">{SAVED[saved]}</p> : null}
      <form action={saveVipSettingsAction.bind(null, guildId)} className="card space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Store</h2>
        <p className="text-sm text-soft">
          KOBA never takes, holds or checks the money: it goes straight to your payment page. Sell cosmetic or convenience perks only (Facepunch&apos;s rules). Post the store in a channel with /server post → VIP store.
        </p>
        <Toggle name="enabled" label="The store is open" defaultChecked={s.enabled} />
        <div className="grid gap-3 sm:grid-cols-[1fr_6rem]">
          <Field label="Your payment link" hint="Full https:// link, like https://cash.app/$yourtag/{amount}. {amount} becomes the price.">
            <input name="payUrl" type="url" defaultValue={s.payUrl ?? ""} placeholder="https://" className="field" />
          </Field>
          <Field label="Sign">
            <input name="currencySign" maxLength={4} defaultValue={s.currencySign} className="field" />
          </Field>
        </div>
        <Field label="Note in the receipt" hint="What to put in the payment note, your refund rules...">
          <textarea name="payNote" rows={2} maxLength={500} defaultValue={s.payNote} className="field" />
        </Field>
        <button className="btn-primary w-full sm:w-auto">Save store</button>
      </form>

      <h2 className="mt-6 mb-2 font-display text-lg font-bold title-shadow">Items · {items.length}</h2>
      <div className="space-y-3">
        {items.map((it) => (
          <details key={it.id} className="card">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
              <span>
                <span className="font-semibold">{it.name}</span>
                <span className="block text-xs text-muted">
                  {formatPrice(it.priceCents, s.currencySign)} · @{roles.find((r) => r.id === it.roleId)?.name ?? "deleted role"} · {it.days ? `${it.days} days` : "forever"}
                  {it.stock !== null ? ` · ${it.stock} left` : ""}
                  {it.enabled ? "" : " · hidden"}
                </span>
              </span>
            </summary>
            <ItemForm guildId={guildId} item={it} roles={roles} />
            <form action={deleteVipItemAction.bind(null, guildId, it.id)} className="mt-3">
              <button className="btn-ghost w-full text-sm">Delete {it.name}</button>
            </form>
          </details>
        ))}
        <details className="card" open={items.length === 0}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center font-semibold">New item</summary>
          <ItemForm guildId={guildId} roles={roles} />
        </details>
      </div>

      <section className="card mt-6 space-y-2">
        <h2 className="font-display text-lg font-bold title-shadow">Sales</h2>
        {sales.length === 0 ? <p className="text-sm text-muted">No sales yet.</p> : null}
        <ul className="space-y-2">
          {sales.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {p.itemName} · {formatPrice(p.priceCents, s.currencySign)}
                </span>
                <span className="block text-xs text-muted">
                  Buyer {p.buyerId} · {p.status}
                  {p.expiresAt && p.status === "delivered" ? ` · ends ${p.expiresAt.toISOString().slice(0, 10)}` : ""} · {p.createdAt.toISOString().slice(0, 10)}
                </span>
              </span>
              {p.status === "delivered" ? (
                <form action={refundVipAction.bind(null, guildId, p.id)}>
                  <button className="btn-ghost min-h-10 text-sm">Refunded</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function ItemForm({ guildId, item, roles }: { guildId: string; item?: VipItem; roles: Role[] }) {
  return (
    <form action={saveVipItemAction.bind(null, guildId, item?.id ?? null)} className="mt-4 grid gap-3 sm:grid-cols-2">
      <Field label="Name">
        <input name="name" required maxLength={60} defaultValue={item?.name} placeholder="VIP" className="field" />
      </Field>
      <Field label="Price" hint="Like 9.99">
        <input name="price" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={item ? item.priceCents / 100 : ""} className="field" />
      </Field>
      <Field label="Role it gives">
        <Select name="roleId" defaultValue={item?.roleId ?? ""} className="field">
          <option value="">Pick a role</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              @{r.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Days" hint="0 = forever.">
        <input name="days" type="number" min={0} max={3650} inputMode="numeric" defaultValue={item?.days ?? 30} className="field" />
      </Field>
      <Field label="Stock" hint="Leave empty for no limit.">
        <input name="stock" type="number" min={0} inputMode="numeric" defaultValue={item?.stock ?? ""} className="field" />
      </Field>
      <Field label="What it includes">
        <input name="description" maxLength={300} defaultValue={item?.description} placeholder="Coloured name, priority queue, VIP kits" className="field" />
      </Field>
      <div className="sm:col-span-2">
        <Toggle name="enabled" label="For sale" defaultChecked={item?.enabled ?? true} />
      </div>
      <button className="btn-primary sm:col-span-2">{item ? "Save" : "Add item"}</button>
    </form>
  );
}
