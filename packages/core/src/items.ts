import data from "../data/rce-items.json";

/** A Rust Console Edition item. Owners pick these by name; the shortname stays hidden. */
export interface GameItem {
  shortname: string;
  name: string;
  itemId: number | null;
  category: ItemCategory;
  iconUrl?: string | null;
  /** true when an owner added it themselves (not in the built-in list). */
  custom?: boolean;
}

export const ITEM_CATEGORIES = [
  { id: "weapons", label: "Weapons" },
  { id: "ammo", label: "Ammo" },
  { id: "attire", label: "Attire" },
  { id: "construction", label: "Building" },
  { id: "deployables", label: "Deployables" },
  { id: "tools", label: "Tools" },
  { id: "medical", label: "Medical" },
  { id: "food", label: "Food" },
  { id: "resources", label: "Resources" },
  { id: "components", label: "Components" },
  { id: "electrical", label: "Electrical" },
  { id: "traps", label: "Traps" },
  { id: "misc", label: "Misc" },
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number]["id"];

/** The built-in console-only item list. */
export const CONSOLE_ITEMS: readonly GameItem[] = (data.items as GameItem[]).map((i) => ({ ...i }));

const byShortname = new Map(CONSOLE_ITEMS.map((i) => [i.shortname, i]));

export function getItem(shortname: string): GameItem | undefined {
  return byShortname.get(shortname);
}

/**
 * True when players can wear the item, so it may go in a kit's Wear (gear) slots.
 * Only clothing, armour, masks, hats, diving gear and backpacks are wearable; horse gear,
 * armour inserts and the like are filed elsewhere so they can't be put in Wear.
 */
export function isWearable(shortname: string): boolean {
  return getItem(shortname)?.category === "attire";
}

/** An owner's change to the item list, as stored in the CustomItem table. */
export interface ItemOverride {
  shortname: string;
  name?: string | null;
  category?: string | null;
  iconUrl?: string | null;
  hidden?: boolean;
}

/**
 * The item list for one guild: the built-in list with the owner's renames and hidden
 * items applied, plus any items the owner added.
 */
export function itemsForGuild(overrides: readonly ItemOverride[] = []): GameItem[] {
  const map = new Map<string, GameItem>(CONSOLE_ITEMS.map((i) => [i.shortname, { ...i }]));
  for (const o of overrides) {
    const base = map.get(o.shortname);
    if (o.hidden) {
      map.delete(o.shortname);
      continue;
    }
    const category = (ITEM_CATEGORIES.some((c) => c.id === o.category) ? o.category : undefined) as
      | ItemCategory
      | undefined;
    if (base) {
      map.set(o.shortname, {
        ...base,
        name: o.name || base.name,
        category: category ?? base.category,
        iconUrl: o.iconUrl ?? base.iconUrl,
      });
    } else {
      map.set(o.shortname, {
        shortname: o.shortname,
        name: o.name || o.shortname,
        itemId: null,
        category: category ?? "misc",
        iconUrl: o.iconUrl ?? null,
        custom: true,
      });
    }
  }
  return [...map.values()];
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Finds items by display name (or shortname for power users), best matches first.
 * "ak" finds Assault Rifle through its shortname rifle.ak; "assault" finds it by name.
 */
export function searchItems(
  query: string,
  opts: { category?: string; limit?: number; items?: readonly GameItem[] } = {},
): GameItem[] {
  const items = opts.items ?? CONSOLE_ITEMS;
  const limit = opts.limit ?? 25;
  const q = normalize(query);
  const pool = opts.category ? items.filter((i) => i.category === opts.category) : items;
  if (!q) return [...pool].sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);

  const words = q.split(" ");
  const scored: { item: GameItem; score: number }[] = [];
  for (const item of pool) {
    const name = normalize(item.name);
    const short = normalize(item.shortname);
    let score = 0;
    if (name === q) score = 100;
    else if (name.startsWith(q)) score = 80;
    else if (name.split(" ").some((w) => w.startsWith(q))) score = 60;
    else if (words.every((w) => name.includes(w))) score = 50;
    else if (short.split(" ").some((w) => w === q)) score = 45;
    else if (short.includes(q)) score = 30;
    if (score > 0) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return scored.slice(0, limit).map((s) => s.item);
}

/**
 * Where item pictures come from, looked up by shortname: `<base>/<shortname>.png`.
 * Loaded from public CDNs (KOBA does not host them). rustlabs.com started refusing other sites
 * (403) in 2026, so there is a list: each picture tries the next CDN when one fails.
 * NEXT_PUBLIC_ITEM_IMAGE_BASE (comma-separated) puts your own choice first.
 */
// koba checked 2026-12-08: rusthelp and rustclash load; rustedit returned 404, so it was dropped.
export const ITEM_IMAGE_BASES = ["https://cdn.rusthelp.com/images/public", "https://wiki.rustclash.com/img/items180"] as const;
export const DEFAULT_ITEM_IMAGE_BASE = ITEM_IMAGE_BASES[0];

export function itemImageBases(): string[] {
  const own = (process.env.NEXT_PUBLIC_ITEM_IMAGE_BASE ?? "").split(",").map((b) => b.trim()).filter(Boolean);
  return [...new Set([...own, ...ITEM_IMAGE_BASES].map((b) => b.replace(/\/+$/, "")))];
}

export function itemImageBase(): string {
  return itemImageBases()[0]!;
}

/**
 * The picture for an item: the owner's own picture when they set one, otherwise the
 * shortname picture from the first image base. Callers show the category icon if it fails to load.
 */
export function itemImageUrl(shortname: string, iconUrl?: string | null, base = itemImageBase()): string {
  if (iconUrl) return iconUrl;
  return `${base.replace(/\/+$/, "")}/${encodeURIComponent(shortname)}.png`;
}

/** Every picture to try for an item, in order: the owner's own, then each CDN. */
export function itemImageUrls(shortname: string, iconUrl?: string | null): string[] {
  return [...(iconUrl ? [iconUrl] : []), ...itemImageBases().map((b) => itemImageUrl(shortname, null, b))];
}

/** An absolute picture URL (Discord needs one), resolving a relative base against siteUrl. */
export function absoluteItemImageUrl(shortname: string, iconUrl: string | null | undefined, siteUrl?: string): string | null {
  const url = itemImageUrl(shortname, iconUrl);
  if (/^https?:\/\//.test(url)) return url;
  if (!siteUrl) return null;
  return new URL(url, siteUrl.endsWith("/") ? siteUrl : siteUrl + "/").toString();
}
