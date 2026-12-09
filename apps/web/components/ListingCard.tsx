import Link from "next/link";
import { KitCover } from "./KitCover";
import { KobaBoost } from "./boost/KobaBoost";
import { BuyButtons } from "./market/BuyButtons";

export interface ListingCardData {
  id: string;
  title: string;
  kitName: string;
  priceCents: number;
  currency: string;
  hashtags: string[];
  sales: number;
  items: unknown;
  coverSha?: string | null;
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
  const items = (Array.isArray(l.items) ? l.items : []) as { shortname: string; amount?: number }[];
  return (
    <div data-boost-card className="card relative flex h-full flex-col items-stretch gap-3 text-left">
      <div className="relative">
        <KitCover id={l.id} coverSha={l.coverSha} items={items} title={l.title} />
        {/* Above the card link, top right of the picture, so it never blocks opening the kit. */}
        <KobaBoost boostKey={`listing:${l.id}`} title={l.title} className="absolute top-2 right-2 z-10" />
      </div>
      <div className="flex-1">
        <Link href={`/market/${l.id}`} className="font-display text-base font-bold leading-tight after:absolute after:inset-0 after:content-['']">
          {l.title}
        </Link>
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
      <div className="relative z-10">
        <BuyButtons id={l.id} compact />
      </div>
    </div>
  );
}
