import { prisma } from "@kobabot/core";

/** A public page's avatar or banner: redrawn WebP (animated when the upload was an animated GIF). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; which: string }> }) {
  const { id, which } = await params;
  if (which !== "avatar" && which !== "banner") return new Response("Not found", { status: 404 });
  const p = await prisma.publicProfile.findUnique({ where: { id }, select: { avatar: which === "avatar", banner: which === "banner", published: true } });
  const bytes = which === "avatar" ? p?.avatar : p?.banner;
  if (!p || !bytes) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" },
  });
}
