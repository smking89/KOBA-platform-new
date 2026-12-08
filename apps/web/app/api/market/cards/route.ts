import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@kobabot/core";
import { price } from "@/components/ListingCard";
import { kitImageSrc } from "@/lib/kit-image-src";

/** Short cards for the kits in a browser's cart or saved list. Live kits only. */
export async function GET(req: NextRequest) {
  const ids = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter((x) => /^[a-z0-9_-]{1,40}$/i.test(x)).slice(0, 50);
  if (!ids.length) return NextResponse.json({ cards: [] });
  const rows = await prisma.marketListing.findMany({
    where: { id: { in: ids }, status: "live" },
    select: { id: true, title: true, priceCents: true, currency: true, coverSha: true, items: true, seller: { select: { handle: true } } },
  });
  const cards = rows.map((l) => ({ id: l.id, title: l.title, priceCents: l.priceCents, currency: l.currency, price: price(l.priceCents, l.currency), seller: l.seller.handle, image: kitImageSrc(l) }));
  return NextResponse.json({ cards }, { headers: { "Cache-Control": "no-store" } });
}
