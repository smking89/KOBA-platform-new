"use client";
import { useMemo, useState } from "react";
import { ITEM_CATEGORIES, searchItems, type GameItem } from "@kobabot/core/items";
import { Icon, type IconName } from "./Icon";

export interface Picked {
  shortname: string;
  quantity: number;
}


function ItemIcon({ item }: { item: GameItem | undefined }) {
  if (item?.iconUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.iconUrl} alt="" className="size-10 rounded-md bg-surface-2 object-contain" />;
  }
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-koba-black text-neutral-300" aria-hidden>
      <Icon name={(item?.category ?? "misc") as IconName} size={22} />
    </span>
  );
}

/**
 * Pick console items by name or category. No shortnames to type: the shortname is stored
 * in a hidden field and KOBAbot writes the give command.
 */
export function ItemPicker({ items, initial }: { items: GameItem[]; initial: Picked[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | undefined>();
  const [picked, setPicked] = useState<Picked[]>(initial);
  const byShort = useMemo(() => new Map(items.map((i) => [i.shortname, i])), [items]);
  const results = useMemo(() => searchItems(query, { category, items, limit: 30 }), [query, category, items]);

  const add = (shortname: string) =>
    setPicked((p) => (p.some((x) => x.shortname === shortname) ? p : [...p, { shortname, quantity: 1 }]));
  const setQty = (shortname: string, quantity: number) =>
    setPicked((p) => p.map((x) => (x.shortname === shortname ? { ...x, quantity: Math.max(1, Math.min(100000, quantity || 1)) } : x)));
  const remove = (shortname: string) => setPicked((p) => p.filter((x) => x.shortname !== shortname));

  return (
    <div className="space-y-3">
      <input type="hidden" name="gameItems" value={JSON.stringify(picked)} />

      {picked.length > 0 ? (
        <ul className="space-y-2">
          {picked.map((p) => {
            const item = byShort.get(p.shortname);
            return (
              <li key={p.shortname} className="flex flex-wrap items-center gap-3 rounded-lg border border-koba-red/60 bg-surface-2 p-2">
                <ItemIcon item={item} />
                <span className="min-w-0 flex-1 truncate font-semibold">{item?.name ?? p.shortname}</span>
                <div className="order-last flex w-full items-center justify-end sm:order-none sm:w-auto">
                  <button type="button" className="btn-ghost min-h-10 px-3" onClick={() => setQty(p.shortname, p.quantity - 1)} aria-label="Less">
                    <Icon name="minus" size={18} />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={p.quantity}
                    onChange={(e) => setQty(p.shortname, Number(e.target.value))}
                    className="field mx-1 w-20 text-center"
                    aria-label={`Quantity of ${item?.name ?? p.shortname}`}
                  />
                  <button type="button" className="btn-ghost min-h-10 px-3" onClick={() => setQty(p.shortname, p.quantity + 1)} aria-label="More">
                    <Icon name="plus" size={18} />
                  </button>
                </div>
                <button type="button" onClick={() => remove(p.shortname)} className="grid size-10 place-items-center rounded-lg hover:bg-koba-red" aria-label="Remove">
                  <Icon name="close" size={20} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted">No game items yet. Search below and tap to add.</p>
      )}

      <div className="relative">
        <Icon name="search" size={20} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-500" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search items, e.g. assault rifle, ammo, metal"
          className="field pl-10"
        />
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <button
          type="button"
          onClick={() => setCategory(undefined)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${!category ? "border-koba-red bg-koba-red" : "border-line"}`}
        >
          <Icon name="stack" active={!category} size={18} />
          All
        </button>
        {ITEM_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id === category ? undefined : c.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${category === c.id ? "border-koba-red bg-koba-red" : "border-line"}`}
          >
            <Icon name={c.id} active={category === c.id} size={18} />
            {c.label}
          </button>
        ))}
      </div>
      <ul className="grid max-h-80 gap-2 overflow-y-auto sm:grid-cols-2">
        {results.map((item) => {
          const isPicked = picked.some((p) => p.shortname === item.shortname);
          return (
            <li key={item.shortname}>
              <button
                type="button"
                onClick={() => add(item.shortname)}
                disabled={isPicked}
                className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface-2 p-2 text-left hover:border-koba-red disabled:opacity-40"
              >
                <ItemIcon item={item} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{item.name}</span>
                  <span className="block truncate text-xs text-muted">{ITEM_CATEGORIES.find((c) => c.id === item.category)?.label}</span>
                </span>
                <Icon name={isPicked ? "check" : "plus"} size={20} className="text-koba-red" />
              </button>
            </li>
          );
        })}
        {results.length === 0 ? <li className="text-sm text-muted">No items match.</li> : null}
      </ul>
    </div>
  );
}
