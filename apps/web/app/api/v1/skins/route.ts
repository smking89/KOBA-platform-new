import { prisma, skinImageUrl } from "@kobabot/core";
import { intParam, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

export const GET = v1("/v1/skins", "catalog:read", async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const shortname = sp.get("shortname")?.trim() || undefined;
  const skins = await prisma.skin.findMany({ where: shortname ? { shortname } : {}, orderBy: { id: "asc" }, take: intParam(sp, "limit", 100, 1, 500) });
  return json({ count: skins.length, skins: skins.map((s) => ({ id: s.id, shortname: s.shortname, name: s.name, category: s.category, image: skinImageUrl(s.id, s.imageUrl) })) }, { cache: "public, max-age=3600" });
});
