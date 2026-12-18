import { cosmeticImage } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** A creator cosmetic's picture (redrawn WebP). Live ones for anyone; ones in review only for their creator and staff. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let bytes = await cosmeticImage(id);
  let open = true;
  if (!bytes) {
    const s = await getSession().catch(() => null);
    bytes = s ? await cosmeticImage(id, s.userId) : null;
    open = false;
  }
  if (!bytes) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "image/webp",
      // Live pictures change only if staff take them down, so a short public cache; review pictures are private.
      "cache-control": open ? "public, max-age=600" : "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
      "access-control-allow-origin": "*",
    },
  });
}
