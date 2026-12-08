import { NextResponse, type NextRequest } from "next/server";
import { SHORTNAME, prisma, skinImageUrl } from "@kobabot/core";

/** Skins in the KOBA catalogue for one item. Public and cacheable. */
export async function GET(req: NextRequest) {
  const item = req.nextUrl.searchParams.get("item") ?? "";
  if (!SHORTNAME.test(item)) return NextResponse.json({ skins: [] }, { status: 400 });
  const rows = await prisma.skin.findMany({ where: { shortname: item }, orderBy: [{ releasedAt: "desc" }, { name: "asc" }], take: 200 });
  return NextResponse.json(
    { skins: rows.map((s) => ({ id: s.id, name: s.name, image: skinImageUrl(s.id, s.imageUrl) })) },
    { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=3600" } },
  );
}
