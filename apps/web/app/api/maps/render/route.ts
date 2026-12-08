import { type NextRequest, NextResponse } from "next/server";
import { guildMapMark } from "@kobabot/core";
import { clientIp } from "@/lib/kit-rcon";
import { MAP_API_PER_MINUTE, cachedMap, mapQuery, overLimit } from "@/lib/map-api";

/** KOBA's own pages draw map previews with this (and owners' watermark previews). Developers use /v1/maps/render with a key. */
export async function GET(req: NextRequest) {
  const q = mapQuery(req.nextUrl.searchParams);
  if ("error" in q) return NextResponse.json({ error: q.error }, { status: 400 });
  if (overLimit(clientIp(req.headers))) return NextResponse.json({ error: `At most ${MAP_API_PER_MINUTE} maps a minute.` }, { status: 429, headers: { "retry-after": "60" } });
  // ?guild= uses that server's own watermark when it has a paid plan (else the KOBA mark).
  const guild = req.nextUrl.searchParams.get("guild");
  const mark = guild && /^\d{1,25}$/.test(guild) ? await guildMapMark(guild) : undefined;
  const r = await cachedMap(q, mark);
  return new Response(new Uint8Array(r.png), {
    headers: { "content-type": "image/png", "cache-control": guild ? "public, max-age=300" : "public, max-age=31536000, immutable", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" },
  });
}
