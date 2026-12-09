import { guildMapMark, prisma, renderMapPng, storedSpawned } from "@kobabot/core";

/**
 * KOBA's map picture for one wipe: the server's seed and size with the monuments that spawned marked. Discord
 * loads it for the wipe post. Approximate (KOBA's own generator), and the same picture for the life of the wipe.
 */
const cache = new Map<string, Buffer>();

export async function GET(_req: Request, { params }: { params: Promise<{ wipeId: string }> }) {
  const { wipeId } = await params;
  if (!/^[a-z0-9]{10,40}$/.test(wipeId)) return new Response("Not found", { status: 404 });
  let png = cache.get(wipeId);
  if (!png) {
    const w = await prisma.serverWipe.findUnique({ where: { id: wipeId }, select: { seed: true, worldSize: true, spawned: true, server: { select: { guildId: true } } } });
    if (!w?.seed || !w.worldSize) return new Response("Not found", { status: 404 });
    const wanted = storedSpawned(w.spawned).map((m) => m.label);
    const mark = await guildMapMark(w.server.guildId);
    png = (await renderMapPng({ seed: w.seed, size: w.worldSize, px: 768, wanted: wanted.length ? wanted : undefined, markers: true, mark })).png;
    cache.set(wipeId, png);
    if (cache.size > 30) cache.delete(cache.keys().next().value!);
  }
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
}
