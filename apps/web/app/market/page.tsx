import Link from "next/link";
import { type ListingSort, type TagKind, searchListings } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { ListingCard } from "@/components/ListingCard";
import { PublicShell } from "@/components/PublicShell";

export const metadata = { title: "KOBA marketplace · Rust Console kits", description: "Kits from every Rust Console server in one marketplace." };

const SORTS: { id: ListingSort; label: string }[] = [
  { id: "top", label: "Top" },
  { id: "new", label: "New" },
  { id: "price", label: "Price" },
];

export default async function Market({ searchParams }: { searchParams: Promise<{ q?: string; tag?: string; at?: string; sort?: string }> }) {
  const p = await searchParams;
  const sort = (SORTS.find((s) => s.id === p.sort)?.id ?? "top") as ListingSort;
  const [kind, handle] = (p.at ?? "").split(":");
  const tag = kind && handle && ["user", "shop", "clan"].includes(kind) ? { kind: kind as TagKind, handle } : undefined;
  const listings = await searchListings({ q: p.q, hashtag: p.tag, tag, sort });
  const href = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ q: p.q, tag: p.tag, at: p.at, sort, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/market?${q}`;
  };
  return (
    <PublicShell active="/market" wide>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold title-shadow">Marketplace</h1>
          <p className="text-sm text-soft">Kits from every Rust Console server, in one place.</p>
        </div>
        <Link href="/market/sell" className="btn-primary">
          <Icon name="plus" size={18} /> Sell your kits
        </Link>
      </div>
      <form className="relative mb-3" action="/market">
        <Icon name="search" size={18} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input name="q" defaultValue={p.q} placeholder="Search kits" aria-label="Search kits" className="field pl-9" />
        {p.tag ? <input type="hidden" name="tag" value={p.tag} /> : null}
        <input type="hidden" name="sort" value={sort} />
      </form>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {SORTS.map((s) => (
          <Link key={s.id} href={href({ sort: s.id })} aria-current={s.id === sort ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${s.id === sort ? "border-koba-red bg-koba-red/15" : "border-line"}`}>
            {s.label}
          </Link>
        ))}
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
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {listings.map((l) => (
          <li key={l.id}>
            <ListingCard l={l} />
          </li>
        ))}
      </ul>
    </PublicShell>
  );
}
