import { CONSOLE_ITEMS, ITEM_CATEGORIES, prisma } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { ItemImage } from "@/components/ItemImage";
import { Field, PageHeader } from "@/components/Form";
import { addCustomItem, setItemHidden } from "../actions";
import { Select } from "@/components/Select";

export const metadata = { title: "Item list" };

export default async function Items({
  params,
  searchParams,
}: {
  params: Promise<{ guildId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { guildId } = await params;
  const { q = "" } = await searchParams;
  const overrides = await prisma.customItem.findMany({ where: { guildId } });
  const hidden = new Set(overrides.filter((o) => o.hidden).map((o) => o.shortname));
  const custom = overrides.filter((o) => !CONSOLE_ITEMS.some((i) => i.shortname === o.shortname) && !o.hidden);
  const query = q.toLowerCase();
  const list = CONSOLE_ITEMS.filter((i) => !query || i.name.toLowerCase().includes(query) || i.shortname.includes(query)).slice(0, 60);

  return (
    <>
      <PageHeader
        title="Item list"
        subtitle={`${CONSOLE_ITEMS.length} Rust Console Edition items are built in. Hide items your server doesn't use, or add new ones after a console update.`}
      />

      <form action={addCustomItem.bind(null, guildId)} className="card mb-4 grid gap-4 sm:grid-cols-2">
        <h2 className="flex items-center gap-2 font-bold sm:col-span-2"><Icon name="plus" size={20} /> Add an item</h2>
        <Field label="Name">
          <input name="name" required maxLength={80} placeholder="New Console Item" className="field" />
        </Field>
        <Field label="Shortname" hint="Only needed once, when adding an item the list doesn't have.">
          <input name="shortname" required maxLength={80} pattern="[a-zA-Z0-9._\-]+" placeholder="new.item" className="field" />
        </Field>
        <Field label="Category">
          <Select name="category" className="field">
            {ITEM_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Icon link (optional)">
          <input name="iconUrl" type="url" className="field" />
        </Field>
        <button className="btn-primary sm:col-span-2">Add item</button>
      </form>

      {custom.length > 0 ? (
        <section className="card mb-4">
          <h2 className="font-bold">Your added items</h2>
          <ul className="mt-2 divide-y divide-line">
            {custom.map((c) => (
              <li key={c.id} className="flex min-h-11 items-center justify-between gap-2">
                <span className="flex items-center gap-3">
                  <ItemImage shortname={c.shortname} category={c.category ?? undefined} iconUrl={c.iconUrl} size="sm" />
                  {c.name ?? c.shortname}
                </span>
                <form action={setItemHidden.bind(null, guildId, c.shortname, true)}>
                  <button className="text-sm text-koba-red">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form className="mb-3">
        <input name="q" type="search" defaultValue={q} placeholder="Search the built-in list" className="field" />
      </form>
      <ul className="card divide-y divide-line p-0 md:p-0">
        {list.map((i) => {
          const isHidden = hidden.has(i.shortname);
          return (
            <li key={i.shortname} className="flex min-h-12 items-center justify-between gap-3 px-4">
              <span className={`flex items-center gap-3 ${isHidden ? "text-muted line-through" : ""}`}>
                <ItemImage shortname={i.shortname} category={i.category} size="sm" />
                {i.name}
              </span>
              <form action={setItemHidden.bind(null, guildId, i.shortname, !isHidden)}>
                <button className="min-h-11 text-sm text-muted hover:text-white">{isHidden ? "Show" : "Hide"}</button>
              </form>
            </li>
          );
        })}
      </ul>
      {list.length === 60 ? <p className="mt-2 text-center text-xs text-muted">Showing the first 60. Search to find more.</p> : null}
    </>
  );
}
