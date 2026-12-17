import { type NextRequest, NextResponse } from "next/server";
import { qrTestStyle, recordQrScan } from "@kobabot/core";

/**
 * KOBA QR short link. Every tracked QR code points here, so its owner can change the target without a new code.
 * Counts the scan (a number per day, nothing about the scanner) and forwards. Never cached, so every scan counts.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const base = process.env.WEB_URL ?? req.nextUrl.origin;
  const test = qrTestStyle(slug.toLowerCase());
  if (test) return NextResponse.redirect(new URL(`/tools/qr/test?style=${test}`, base), 302);
  const hit = await recordQrScan(slug.toLowerCase());
  const res = !hit
    ? NextResponse.redirect(new URL("/coupon/missing", base), 302)
    : hit.kind === "coupon"
      ? NextResponse.redirect(new URL(`/coupon/${slug.toLowerCase()}`, base), 302)
      : NextResponse.redirect(hit.url, 302);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
