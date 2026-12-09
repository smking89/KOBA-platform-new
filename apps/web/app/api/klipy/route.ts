import { NextResponse, type NextRequest } from "next/server";
import { klipyConfigured, klipySearch, type KlipyItem } from "@kobabot/core";
import { getSession } from "@/lib/session";

// Same searches are asked again and again ("gg", trending): keep answers 10 minutes so KLIPY's rate limit lasts.
const cache = new Map<string, { at: number; value: { items: KlipyItem[]; hasNext: boolean } }>();
const TTL = 10 * 60_000;
// And at most 60 searches a minute per player.
const hits = new Map<string, number[]>();

/** GIF and sticker search for the message box. Signed-in players only; the KLIPY key stays on the server. */
export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!klipyConfigured()) return NextResponse.json({ error: "GIFs aren't set up yet." }, { status: 503 });
  const sp = req.nextUrl.searchParams;
  const kind = sp.get("kind") === "sticker" ? "sticker" : "gif";
  const q = (sp.get("q") ?? "").trim().toLowerCase().slice(0, 50);
  const page = Math.max(1, Math.min(20, Number(sp.get("page")) || 1));

  const now = Date.now();
  const mine = (hits.get(s.userId) ?? []).filter((t) => now - t < 60_000);
  if (mine.length >= 60) return NextResponse.json({ error: "Too many searches. Wait a moment." }, { status: 429 });
  hits.set(s.userId, [...mine, now]);

  const key = `${kind}|${q}|${page}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL) return NextResponse.json(hit.value, { headers: { "cache-control": "private, max-age=60" } });
  try {
    const value = await klipySearch(kind, q, s.userId, page);
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: now, value });
    return NextResponse.json(value, { headers: { "cache-control": "private, max-age=60" } });
  } catch (e) {
    console.warn("klipy search:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "GIFs didn't load. Try again." }, { status: 502 });
  }
}
