import { type NextRequest, NextResponse } from "next/server";
import { clientIp } from "@/lib/kit-rcon";
import { MAP_API_PER_MINUTE, cachedMap, mapQuery, overLimit } from "@/lib/map-api";

/** Public map API: a PNG of a seed from KOBA's own generator. */
export async function GET(req: NextRequest) {
  const q = mapQuery(req.nextUrl.searchParams);
  if ("error" in q) return NextResponse.json({ error: q.error }, { status: 400 });
  if (overLimit(clientIp(req.headers))) return NextResponse.json({ error: `At most ${MAP_API_PER_MINUTE} maps a minute.` }, { status: 429, headers: { "retry-after": "60" } });
  const r = await cachedMap(q);
  return new Response(new Uint8Array(r.png), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" },
  });
}
