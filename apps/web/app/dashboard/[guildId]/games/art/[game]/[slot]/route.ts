import { getGameAsset, isGameId } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** An owner's uploaded game picture, for the dashboard preview. Only that server's staff can see it. */
export async function GET(_req: Request, { params }: { params: Promise<{ guildId: string; game: string; slot: string }> }) {
  const { guildId, game, slot } = await params;
  const session = await getSession();
  if (!session || !session.guildIds.includes(guildId) || !isGameId(game)) return new Response("Not found", { status: 404 });
  const png = await getGameAsset(guildId, game, slot);
  if (!png) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
