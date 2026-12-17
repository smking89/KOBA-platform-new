import { prisma, isQrSlug, qrTarget, type QrKind } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { CopyButton } from "./CopyButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Coupon · KOBA", robots: { index: false } };

/** The page a coupon QR code opens (via /q/<slug>, which counts the scan). Unknown or paused codes say so. */
export default async function Coupon({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const row = isQrSlug(slug) ? await prisma.qrCode.findUnique({ where: { slug }, include: { guild: { select: { name: true } } } }) : null;
  const content = (row?.content ?? {}) as Record<string, string>;
  let link: string | null = null;
  try {
    link = row ? qrTarget(row.kind as QrKind, content) : null;
  } catch {
    link = null;
  }
  return (
    <PublicShell active="">
      <div className="mx-auto max-w-md">
        {!row || !row.enabled || row.kind !== "coupon" ? (
          <div className="card text-center">
            <h1 className="font-display text-2xl font-bold">This QR code isn't active</h1>
            <p className="mt-2 text-sm text-soft">Its owner paused or removed it.</p>
          </div>
        ) : (
          <div className="card text-center">
            <p className="text-sm text-soft">{row.guild.name}</p>
            <h1 className="mt-1 font-display text-2xl font-bold title-shadow">{content.headline}</h1>
            <p className="mt-4 rounded-xl border border-dashed border-white/40 px-4 py-3 font-display text-3xl font-bold tracking-widest">{content.code}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <CopyButton text={content.code ?? ""} />
              {link ? (
                <a href={link} rel="noopener noreferrer" className="btn-primary">
                  Use it now
                </a>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </PublicShell>
  );
}
