import { listingImage } from "@kobabot/core";

/** A listing's picture: the seller's cover, or the one KOBA makes from the kit's items. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const img = await listingImage(id);
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.png), {
    headers: {
      "content-type": "image/png",
      // The owner's own picture never changes for this ?v=. A made one holds Rust item art, so nobody
      // (us, browsers, CDNs) keeps it longer than an hour; one missing item pictures is retried soon.
      "cache-control": !img.made ? "public, max-age=31536000, immutable" : img.etag ? "public, max-age=3600" : "public, max-age=300",
      ...(img.etag ? { etag: `"${img.etag}"` } : {}),
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
    },
  });
}
