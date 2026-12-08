import { ApiError, searchListings } from "@kobabot/core";
import { SANDBOX, intParam, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

export const GET = v1("/v1/market/listings", "market:read", async ({ req, caller }) => {
  const sp = req.nextUrl.searchParams;
  const limit = intParam(sp, "limit", 20, 1, 50);
  const sort = sp.get("sort") ?? "new";
  if (!["new", "top", "price"].includes(sort)) throw new ApiError(400, "bad_param", "sort must be new, top or price.");
  if (caller.sandbox) return json({ sandbox: true, listings: SANDBOX.listings });
  const site = process.env.WEB_URL ?? "";
  const rows = await searchListings({ q: sp.get("q") ?? undefined, hashtag: sp.get("hashtag") || undefined, sort: sort as "new" | "top" | "price", take: limit });
  return json(
    {
      listings: rows.map((l) => ({
        id: l.id,
        title: l.title,
        kitName: l.kitName,
        priceCents: l.priceCents,
        currency: l.currency,
        hashtags: l.hashtags,
        seller: { handle: l.seller.handle, name: l.seller.name },
        server: l.claim.hostname,
        sales: l.sales,
        items: (l.items as { shortname: string; amount: number }[]).map((i) => ({ shortname: i.shortname, amount: i.amount })),
        url: `${site}/market/${l.id}`,
      })),
    },
    { cache: "public, max-age=60" },
  );
});
