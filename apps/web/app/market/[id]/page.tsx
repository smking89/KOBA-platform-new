import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { KIT_SLOTS, getItem, prisma, recordSignal, stripeConfigured } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { ItemImage } from "@/components/ItemImage";
import { KitCover } from "@/components/KitCover";
import { price } from "@/components/ListingCard";
import { PublicShell } from "@/components/PublicShell";
import { clientIp } from "@/lib/kit-rcon";
import { getSession } from "@/lib/session";
import { BuyButtons } from "@/components/market/BuyButtons";
import { kitImageSrc } from "@/lib/kit-image-src";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await prisma.marketListing.findFirst({ where: { id, status: "live" }, select: { id: true, title: true, description: true, coverSha: true, items: true, priceCents: true, currency: true } });
  if (!l) return { title: "Kit not found · KOBA marketplace" };
  const image = `${process.env.WEB_URL ?? ""}${kitImageSrc(l)}`;
  const description = `${price(l.priceCents, l.currency)} · ${l.description?.slice(0, 140) || "A Rust Console kit on the KOBA marketplace."}`;
  return {
    title: `${l.title} · KOBA marketplace`,
    description,
    openGraph: { title: l.title, description, images: [{ url: image, width: 900, height: 1200 }] },
    twitter: { card: "summary", title: l.title, description, images: [image] },
  };
}

export default async function Listing({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const l = await prisma.marketListing.findFirst({ where: { id, status: "live" }, omit: { cover: true, autoImage: true }, include: { seller: true, claim: { select: { hostname: true } }, tags: { where: { removed: false } } } });
  if (!l) notFound();
  const session = await getSession();
  await recordSignal({ type: "listing", id: l.id, kind: "view", actor: { userId: session?.userId, ip: clientIp(await headers()) }, ownerIds: [l.sellerId] }).catch(() => false);
  const items = l.items as { shortname: string; amount: number; container: string; slot: number; skinId?: number | null }[];
  return (
    <PublicShell active="/market">
      <Link href="/market" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-soft">
        <Icon name="back" size={16} /> Marketplace
      </Link>
      <div className="grid gap-4 md:grid-cols-[1fr_320px]">
        <section className="card space-y-4">
          <KitCover id={l.id} coverSha={l.coverSha} items={items} title={l.title} className="mx-auto max-w-sm" />
          <div>
            <h1 className="font-display text-2xl font-bold title-shadow">{l.title}</h1>
            <p className="text-sm text-muted">
              Kit &quot;{l.kitName}&quot; on {l.claim.hostname || "a Rust Console server"} · sold by{" "}
              <Link href={`/market?at=shop:${l.seller.handle}`} className="underline">
                @{l.seller.handle}
              </Link>
            </p>
          </div>
          {l.description ? <p className="whitespace-pre-wrap text-sm text-soft">{l.description}</p> : null}
          {KIT_SLOTS.map((g) => {
            const here = items.filter((i) => i.container === g.container).sort((a, b) => a.slot - b.slot);
            if (!here.length) return null;
            return (
              <div key={g.container}>
                <p className="stat-label mb-1.5">{g.label}</p>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {here.map((i) => (
                    <li key={`${i.container}${i.slot}`} className="flex items-center gap-2 rounded-xl border border-line bg-[#0d1433] p-2 text-sm">
                      <ItemImage shortname={i.shortname} category={getItem(i.shortname)?.category} />
                      <span className="min-w-0">
                        <span className="block truncate">{getItem(i.shortname)?.name ?? i.shortname}</span>
                        <span className="block text-xs text-muted">
                          x{i.amount}
                          {i.skinId ? " · skin" : ""}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            {l.hashtags.map((h) => (
              <Link key={h} href={`/market?tag=${h}`} className="text-sm text-koba-gold">
                #{h}
              </Link>
            ))}
            {l.tags.map((t) => (
              <Link key={t.id} href={`/market?at=${t.kind}:${t.handle}`} className="inline-flex items-center gap-1 text-sm text-soft">
                <Icon name="at" size={14} />
                {t.handle} <span className="text-xs text-muted">({t.kind})</span>
              </Link>
            ))}
          </div>
          <p className="text-xs text-muted">Skins can only be applied by players who own them.</p>
        </section>
        <aside className="card h-fit space-y-3">
          <p className="stat-value text-3xl">{price(l.priceCents, l.currency)}</p>
          {error ? (
            <p className="flex items-center gap-2 text-sm text-koba-gold">
              <Icon name="warning" size={16} /> {error}
            </p>
          ) : null}
          {stripeConfigured() ? (
            <BuyButtons id={l.id} />
          ) : (
            <p className="text-sm text-muted">Payments are not set up yet.</p>
          )}
          <p className="text-xs text-muted">Paid securely through Stripe. {l.sales} sold.</p>
        </aside>
      </div>
    </PublicShell>
  );
}
