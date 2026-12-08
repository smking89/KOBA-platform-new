import { CONSOLE_ITEMS, ITEM_CATEGORIES, absoluteItemImageUrl, searchItems } from "@kobabot/core/items";
import { ApiError } from "@kobabot/core";
import { intParam, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

export const GET = v1("/v1/items", "catalog:read", async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const limit = intParam(sp, "limit", 100, 1, 500);
  const category = sp.get("category") || undefined;
  if (category && !ITEM_CATEGORIES.some((c) => c.id === category)) throw new ApiError(400, "bad_param", `category must be one of ${ITEM_CATEGORIES.map((c) => c.id).join(", ")}.`);
  const q = sp.get("q")?.trim() ?? "";
  const list = q ? searchItems(q, { category, limit }) : CONSOLE_ITEMS.filter((i) => !category || i.category === category).slice(0, limit);
  return json(
    { count: list.length, items: list.map((i) => ({ shortname: i.shortname, name: i.name, itemId: i.itemId, category: i.category, image: absoluteItemImageUrl(i.shortname, i.iconUrl, process.env.WEB_URL) })) },
    { cache: "public, max-age=3600" },
  );
});
