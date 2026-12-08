import { cachedMap, mapQuery } from "@/lib/map-api";
import { apiError, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** PNG of a seed from KOBA's own generator, with the grey KOBA mark. */
export const GET = v1("/v1/maps/render", "maps:read", async ({ req }) => {
  const q = mapQuery(req.nextUrl.searchParams);
  if ("error" in q) return apiError(400, "bad_param", q.error!);
  const r = await cachedMap(q);
  return new Response(new Uint8Array(r.png), { headers: { "content-type": "image/png", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" } });
});
