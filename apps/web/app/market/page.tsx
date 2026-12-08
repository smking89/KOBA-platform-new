import Link from "next/link";
import { type ListingSort, type TagKind, searchListings } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { ListingCard, price } from "@/components/ListingCard";
import { CartLink } from "@/components/market/CartLink";
import { SwipeStack } from "@/components/market/SwipeStack";
import { kitImageSrc } from "@/lib/kit-image-src";
import { PublicShell } from "@/components/PublicShell";

export const metadata = { title: "KOBA marketplace · Rust Console kits", description: "Kits from every Rust Console server in one marketplace." };

const SORTS: { id: ListingSort; label: string }[] = [
  { id: "top", label: "Top" },
  { id: "new", label: "New" },
  { id: "price", label: "Price" },
];

export default async function Market({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string; at?: string; sort?: string; view?: string }> }) {
  const p = await searchParams;
  const sort = (SORTS.find((s) => s.id === p.sort)?.id ?? "top") as ListingSort;
  const [kind, handle] = (p.at ?? "").split(":");
  const tag = kind && handle && ["user", "shop", "clan"].includes(kind) ? { kind: kind as TagKind, handle } : undefined;
  const view = p.view === "grid" ? "grid" : "swipe";
  const listings = await searchListings({ q: p.q, hashtag: p.tag, tag, sort, take: 60 });
  const href = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ q: p.q, tag: p.tag, at: p.at, sort, view: view === "grid" ? "grid" : undefined, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/market?${q}`;
  };
  return (
    <PublicShell active="/market" wide>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold title-shadow">Marketplace</h1>
          <p className="text-sm text-soft">Kits from every Rust Console server, in one place.</p>
        </div>
        <div className="flex gap-2">
          <CartLink />
          <Link href="/market/sell" className="btn-primary">
            <Icon name="plus" size={18} /> Sell
          </Link>
        </div>
      </div>
      <form className="relative mb-3" action="/market">
        <Icon name="search" size={18} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input name="q" defaultValue={p.q} placeholder="Search kits" aria-label="Search kits" className="field pl-9" />
        {p.tag ? <input type="hidden" name="tag" value={p.tag} /> : null}
        <input type="hidden" name="sort" value={sort} />
      </form>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {SORTS.map((s) => (
          <Link key={s.id} href={href({ sort: s.id })} aria-current={s.id === sort ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${s.id === sort ? "border-white ring-1 ring-white font-bold text-white" : "border-line"}`}>
            {s.label}
          </Link>
        ))}
        <span className="ml-auto flex gap-1" role="group" aria-label="Layout">
          <Link href={href({ view: undefined })} aria-current={view === "swipe" ? "page" : undefined} className="grid size-10 place-items-center rounded-full border border-line" aria-label="Swipe cards">
            <Icon name="cards" size={20} active={view === "swipe"} />
          </Link>
          <Link href={href({ view: "grid" })} aria-current={view === "grid" ? "page" : undefined} className="grid size-10 place-items-center rounded-full border border-line" aria-label="Grid">
            <Icon name="grid" size={20} active={view === "grid"} />
          </Link>
        </span>
        {p.tag ? (
          <Link href={href({ tag: undefined })} className="inline-flex min-h-10 items-center gap-1 rounded-full border border-koba-gold px-3 text-sm text-koba-gold">
            #{p.tag} <Icon name="close" size={14} />
          </Link>
        ) : null}
        {tag ? (
          <Link href={href({ at: undefined })} className="inline-flex min-h-10 items-center gap-1 rounded-full border border-koba-gold px-3 text-sm text-koba-gold">
            @{tag.handle} <Icon name="close" size={14} />
          </Link>
        ) : null}
      </div>
      {listings.length === 0 ? <p className="card text-sm text-muted">No kits match yet.</p> : null}
      {listings.length && view === "swipe" ? (
        <SwipeStack
          kits={listings.map((l) => ({
            id: l.id,
            title: l.title,
            image: kitImageSrc(l),
            price: price(l.priceCents, l.currency),
            seller: l.seller.handle,
            server: l.claim.hostname || "Rust Console server",
            hashtags: l.hashtags,
            sales: l.sales,
            itemCount: Array.isArray(l.items) ? l.items.length : 0,
          }))}
        />
      ) : null}
      {view === "grid" ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {listings.map((l) => (
            <li key={l.id}>
              <ListingCard l={l} />
            </li>
          ))}
        </ul>
      ) : null}
    </PublicShell>
  );
}
