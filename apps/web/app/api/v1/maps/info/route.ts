import { cachedMap, mapQuery } from "@/lib/map-api";
import { apiError, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** Land share, grid and example monument spots for a seed. Approximate: KOBA's generator, not the game's. */
export const GET = v1("/v1/maps/info", "maps:read", async ({ req }) => {
  const q = mapQuery(req.nextUrl.searchParams);
  if ("error" in q) return apiError(400, "bad_param", q.error!);
  const r = await cachedMap(q);
  const scale = q.size / q.px;
  return json(
    {
      seed: q.seed,
      size: q.size,
      preset: q.preset,
      approximate: true,
      landPercent: Math.round(r.landShare * 100),
      gridSquares: r.gridCells,
      monuments: r.monuments.map((m) => ({ name: m.name, x: Math.round(m.x * scale), y: Math.round(m.y * scale), example: true })),
    },
    { cache: "private, max-age=86400" },
  );
});
