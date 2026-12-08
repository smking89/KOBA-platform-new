import { prisma } from "@kobabot/core";

/** A server's map picture. Public: owners upload it to show on server cards and the server listing. */
export async function GET(_req: Request, { params }: { params: Promise<{ serverId: string }> }) {
  const { serverId } = await params;
  const s = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { mapImage: true } });
  if (!s?.mapImage) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(s.mapImage), {
    headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
