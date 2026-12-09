import Link from "next/link";
import { Icon } from "@/components/Icon";
import { notFound } from "next/navigation";
import { itemsForGuild, prisma } from "@kobabot/core";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { ItemPicker } from "@/components/ItemPicker";
import { getGuildRoles } from "@/lib/discord";
import { deleteItem, saveItem } from "../../../../actions";
import { Select } from "@/components/Select";

export default async function ItemPage({
  params,
}: {
  params: Promise<{ guildId: string; shopId: string; itemId: string }>;
}) {
  const { guildId, shopId, itemId } = await params;
  const isNew = itemId === "new";
  const shop = await prisma.shop.findFirst({
    where: { id: shopId, guildId, system: false },
    include: { categories: { orderBy: { sortOrder: "asc" } } },
  });
  if (!shop) notFound();
  const item = isNew
    ? null
    : await prisma.shopItem.findFirst({ where: { id: itemId, shopId }, include: { prices: true, gameItems: true, commands: true } });
  if (!isNew && !item) notFound();

  const [currencies, roles, overrides] = await Promise.all([
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    getGuildRoles(guildId),
    prisma.customItem.findMany({ where: { guildId } }),
  ]);
  const gameItems = itemsForGuild(overrides);
  const base = `/dashboard/${guildId}/shops/${shopId}`;

  return (
    <>
      <Link href={base} className="inline-flex items-center gap-1 text-sm text-muted">
        <Icon name="back" size={16} /> {shop.name}
      </Link>
      <PageHeader title={item ? item.name : "New item"} />

      <form action={saveItem.bind(null, guildId, shopId, item?.id ?? null)} className="space-y-4">
        <section className="card grid gap-4 sm:grid-cols-2">
          <Field label="Name players see">
            <input name="name" required maxLength={80} defaultValue={item?.name} placeholder="AK Starter Kit" className="field" />
          </Field>
          <Field label="Category">
            <Select name="categoryId" defaultValue={item?.categoryId ?? ""} className="field">
              <option value="">Other</option>
              {shop.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description">
              <textarea name="description" maxLength={500} rows={2} defaultValue={item?.description} className="field" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Image link" hint="Optional picture shown in Discord.">
              <input name="imageUrl" type="url" defaultValue={item?.imageUrl ?? ""} placeholder="https://…" className="field" />
            </Field>
          </div>
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">Price</h2>
          <p className="text-sm text-muted">Fill in one or more. Players choose which currency to pay with. Leave empty to not accept it.</p>
          {currencies.length === 0 ? (
            <p className="text-sm text-koba-red">
              Create a currency first on the <Link href={`/dashboard/${guildId}/currencies`} className="underline">Money</Link> page.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {currencies.map((c) => (
                <Field key={c.id} label={c.name}>
                  <input
                    name={`price_${c.id}`}
                    type="number"
                    min={0}
                    inputMode="numeric"
                    defaultValue={item?.prices.find((p) => p.currencyId === c.id)?.amount ?? ""}
                    className="field"
                  />
                </Field>
              ))}
            </div>
          )}
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">What they get in-game</h2>
          <ItemPicker
            items={gameItems}
            initial={item?.gameItems.map((g) => ({ shortname: g.shortname, quantity: g.quantity })) ?? []}
          />
        </section>

        <section className="card grid gap-4 sm:grid-cols-2">
          <h2 className="font-bold sm:col-span-2">Rules</h2>
          <Field label="Stock" hint="Leave empty for unlimited.">
            <input name="stock" type="number" min={0} inputMode="numeric" defaultValue={item?.stock ?? ""} className="field" />
          </Field>
          <Field label="Max per player" hint="Leave empty for no limit.">
            <input name="perPlayerLimit" type="number" min={1} inputMode="numeric" defaultValue={item?.perPlayerLimit ?? ""} className="field" />
          </Field>
          <Field label="Cooldown (minutes)" hint="Time between buys for one player.">
            <input name="cooldownMinutes" type="number" min={0} inputMode="numeric" defaultValue={item?.cooldownMinutes ?? 0} className="field" />
          </Field>
          <Field label="Role needed to buy">
            <Select name="requiredRoleId" defaultValue={item?.requiredRoleId ?? ""} className="field">
              <option value="">Anyone</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  @{r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Give a Discord role" hint="Optional. KOBAbot's role must be above it.">
            <Select name="grantRoleId" defaultValue={item?.grantRoleId ?? ""} className="field">
              <option value="">No role</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  @{r.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="self-end">
            <Toggle name="enabled" label="For sale" defaultChecked={item?.enabled ?? true} />
          </div>
        </section>

        <details className="card">
          <summary className="cursor-pointer font-bold">Advanced: extra console commands</summary>
          <p className="mt-2 text-sm text-muted">
            One per line. Use <code>{"{player}"}</code> for the gamertag, for example <code>{'kit givetoplayer "vip" "{player}"'}</code>.
          </p>
          <textarea
            name="commands"
            rows={3}
            defaultValue={item?.commands.map((c) => c.template).join("\n")}
            className="field mt-2 font-mono text-sm"
          />
        </details>

        <button className="btn-primary sticky bottom-20 w-full shadow-lg shadow-black md:bottom-4">Save item</button>
      </form>

      {item ? (
        <form action={deleteItem.bind(null, guildId, shopId, item.id)} className="mt-4">
          <ConfirmButton message={`Delete ${item.name}?`} className="btn-ghost w-full text-koba-red">
            Delete item
          </ConfirmButton>
        </form>
      ) : null}
    </>
  );
}
