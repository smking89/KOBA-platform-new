import { liveEvents, prisma, storedMonuments } from "@kobabot/core";

export const dynamic = "force-dynamic";

/** Monuments and live events for a server that shares its map publicly. Polled by the live map every 30 s. */
export async function GET(_req: Request, { params }: { params: Promise<{ serverId: string }> }) {
  const { serverId } = await params;
  const s = await prisma.gameServer.findFirst({ where: { id: serverId, enabled: true, ranked: true, mapSha: { not: null } }, select: { monuments: true } });
  if (!s) return Response.json({ error: "not_found" }, { status: 404 });
  const events = (await liveEvents(serverId)).filter((e) => e.live || e.source === "custom");
  return Response.json(
    { monuments: storedMonuments(s.monuments).map(({ label, x, z }) => ({ label, x, z })), events },
    { headers: { "cache-control": "public, max-age=15" } },
  );
}
