import { type NextRequest, NextResponse } from "next/server";
import { clientIp } from "@/lib/kit-rcon";
import { MAP_API_PER_MINUTE, cachedMap, mapQuery, overLimit } from "@/lib/map-api";

/** Public map API: land share, grid size and example monument spots for a seed, as JSON. */
export async function GET(req: NextRequest) {
  const q = mapQuery(req.nextUrl.searchParams);
  if ("error" in q) return NextResponse.json({ error: q.error }, { status: 400 });
  if (overLimit(clientIp(req.headers))) return NextResponse.json({ error: `At most ${MAP_API_PER_MINUTE} maps a minute.` }, { status: 429, headers: { "retry-after": "60" } });
  const r = await cachedMap(q);
  const scale = q.size / q.px;
  const base = `${req.nextUrl.origin}/api/maps/render?${req.nextUrl.searchParams}`;
  return NextResponse.json(
    {
      seed: q.seed,
      size: q.size,
      preset: q.preset,
      approximate: true,
      landPercent: Math.round(r.landShare * 100),
      gridSquares: r.gridCells,
      monuments: r.monuments.map((m) => ({ name: m.name, x: Math.round(m.x * scale), y: Math.round(m.y * scale), example: true })),
      image: base,
      page: `${req.nextUrl.origin}/maps?seed=${q.seed}&size=${q.size}${q.preset !== "default" ? `&preset=${q.preset}` : ""}`,
    },
    { headers: { "cache-control": "public, max-age=86400", "access-control-allow-origin": "*" } },
  );
}
