import { listingImage } from "@kobabot/core";

/** A listing's picture: the seller's cover, or the one KOBA makes from the kit's items. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const img = await listingImage(id);
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.png), {
    headers: {
      "content-type": "image/png",
      // A made picture missing some item pictures is retried soon; a complete one never changes for this ?v=.
      "cache-control": img.etag ? "public, max-age=31536000, immutable" : "public, max-age=300",
      ...(img.etag ? { etag: `"${img.etag}"` } : {}),
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
    },
  });
}
