import Link from "next/link";
import { getItem } from "@kobabot/core/items";
import { ItemImage } from "./ItemImage";

export interface ListingCardData {
  id: string;
  title: string;
  kitName: string;
  priceCents: number;
  currency: string;
  hashtags: string[];
  sales: number;
  items: unknown;
  seller: { handle: string; name: string };
  claim: { hostname: string };
}

export function price(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)}`;
  }
}

export function ListingCard({ l }: { l: ListingCardData }) {
  const items = (Array.isArray(l.items) ? l.items : []) as { shortname: string }[];
  return (
    <Link href={`/market/${l.id}`} className="card row-item flex h-full flex-col gap-3">
      <div className="flex -space-x-2">
        {items.slice(0, 5).map((i, n) => (
          <span key={n} className="rounded-lg border border-line bg-[#0d1433]">
            <ItemImage shortname={i.shortname} category={getItem(i.shortname)?.category} size="md" />
          </span>
        ))}
        {items.length > 5 ? <span className="grid size-10 place-items-center rounded-lg border border-line bg-[#0d1433] text-xs">+{items.length - 5}</span> : null}
      </div>
      <div className="flex-1">
        <p className="font-display text-base font-bold leading-tight">{l.title}</p>
        <p className="mt-0.5 text-xs text-muted">
          @{l.seller.handle} · {l.claim.hostname || "Rust Console server"}
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        {l.hashtags.map((h) => (
          <span key={h} className="text-xs text-koba-gold">
            #{h}
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <span className="stat-value text-lg">{price(l.priceCents, l.currency)}</span>
        <span className="text-xs text-muted">{l.sales} sold</span>
      </div>
    </Link>
  );
}
