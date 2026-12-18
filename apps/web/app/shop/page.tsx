import Link from "next/link";
import { type AstroShopItem, CREATOR_SPECS, astroShopCatalogue, astroShopPrices, astroShopSalesReady, getAstro, liveCosmetics, prisma } from "@kobabot/core";
import { PendingButton } from "@/components/PendingButton";
import { PublicShell } from "@/components/PublicShell";
import type { Look } from "@/components/astro/Looks";
import { getSession } from "@/lib/session";
import { buyAction, buyCreatorAction } from "./actions";
import { CreatorPreview, ShopPreview, ShopSwatch } from "./ShopCard";

export const metadata = { title: "Cosmetics shop", description: "Animated KOBA Astro looks for your player card: avatar decorations, card effects and themed bundles." };

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const KIND: Record<string, string> = { decoration: "Avatar decoration", effect: "Card effect", background: "Card background", name: "Name style", ring: "Avatar ring", frame: "Card frame" };

/** The KOBA cosmetics shop: themed bundles and animated looks, paid with real money through Stripe. */
export default async function ShopPage({ searchParams }: { searchParams: Promise<{ bought?: string; cancelled?: string; error?: string }> }) {
  const q = await searchParams;
  const s = await getSession();
  const astro = s ? await getAstro(s.userId).catch(() => null) : null;
  const owned = astro?.owned ?? [];
  const creatorOwned = new Set(astro?.creator ?? []);
  const creations = await liveCosmetics(60).catch(() => []);
  const makers = new Map((await prisma.marketSeller.findMany({ where: { id: { in: [...new Set(creations.map((c) => c.creatorId))] } }, select: { id: true, name: true, handle: true } }).catch(() => [])).map((m) => [m.id, m]));
  const shop = astroShopCatalogue(owned);
  const sales = astroShopSalesReady();
  const price = astroShopPrices();
  const name = s?.username ?? "KOBA";
  const avatar = s?.avatar ?? null;
  // A different bundle up front each day.
  const featured = shop.bundles[Math.floor(Date.now() / 86_400_000) % Math.max(1, shop.bundles.length)];

  const buy = (item: AstroShopItem, big = false) =>
    item.owned ? (
      <span className="inline-flex min-h-11 items-center rounded-full bg-white/10 px-4 font-display font-bold text-soft">Owned</span>
    ) : !sales.ok ? (
      <span className="inline-flex min-h-11 items-center rounded-full bg-white/10 px-4 font-display font-bold text-soft">{usd(item.payCents)}</span>
    ) : (
      <form action={buyAction.bind(null, item.id)}>
        <PendingButton pending="Opening checkout…" className={`btn-go min-h-11 ${big ? "px-6" : "px-4"}`}>
          {s ? `Buy for ${usd(item.payCents)}` : `Sign in to buy · ${usd(item.payCents)}`}
        </PendingButton>
      </form>
    );

  return (
    <PublicShell active="/shop" wide>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase">Cosmetics shop</h1>
          <p className="text-sm text-soft">Animated looks for your KOBA card. They show in the KOBA app, on the site and in KOBA Rivals.</p>
        </div>
        {s ? (
          <Link href="/me/astro" className="btn-ghost min-h-11 px-4">
            Wear your looks
          </Link>
        ) : null}
      </div>

      {q.error ? (
        <p role="alert" className="card mb-3 text-sm font-bold text-koba-gold">
          {q.error}
        </p>
      ) : null}
      {q.bought ? <p role="status" className="card mb-3 text-sm">Payment received. Your new looks land on your account in a moment: wear them from KOBA Astro.</p> : null}
      {q.cancelled ? <p className="card mb-3 text-sm">Checkout cancelled. Nothing was charged.</p> : null}
      {!sales.ok ? <p className="card mb-3 text-sm text-soft">{sales.reason}</p> : null}

      {featured ? (
        <section className="mb-8 grid items-center gap-6 overflow-hidden rounded-[24px] border border-white/10 bg-gradient-to-br from-[#16285f] via-[#0a1230] to-[#2a0b16] p-5 md:grid-cols-[minmax(0,380px)_1fr] md:p-8">
          <ShopPreview looks={featured.looks as Look[]} name={name} avatar={avatar} />
          <div className="space-y-3">
            <p className="stat-label">Featured bundle</p>
            <h2 className="font-big text-4xl text-white uppercase md:text-5xl">{featured.name}</h2>
            <p className="text-soft">{featured.blurb}</p>
            <ul className="flex flex-wrap gap-3">
              {featured.looks.map((l) => (
                <li key={l.id} className="flex w-[92px] flex-col items-center gap-1 text-center">
                  <ShopSwatch look={l as Look} />
                  <span className="text-[11.5px] leading-tight text-muted">{KIND[l.kind] ?? l.name}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              {buy(featured, true)}
              <span className="text-sm text-muted">
                {!featured.owned && featured.payCents < featured.priceCents ? `You own ${featured.ownedPieces}, so you only pay for the rest.` : `${featured.looks.length} pieces, worth ${usd(featured.looks.length * price.piece)} on their own.`}
              </span>
            </div>
          </div>
        </section>
      ) : null}

      <h2 className="mb-3 font-display text-lg font-bold uppercase">Bundles</h2>
      <div className="mb-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {shop.bundles.map((b) => (
          <article key={b.id} className="flex flex-col gap-3 rounded-[22px] border border-white/10 bg-[#0b1638]/70 p-3">
            <ShopPreview looks={b.looks as Look[]} name={name} avatar={avatar} />
            <div className="flex items-start justify-between gap-2 px-1">
              <div>
                <h3 className="font-display text-lg font-bold text-white">{b.name}</h3>
                <p className="text-xs text-muted">{b.blurb}</p>
              </div>
              {!b.owned && b.payCents < b.priceCents ? <span className="shrink-0 rounded-full bg-koba-red px-2 py-0.5 text-xs font-bold text-white">−{usd(b.priceCents - b.payCents)}</span> : null}
            </div>
            <div className="mt-auto px-1 pb-1">{buy(b)}</div>
          </article>
        ))}
      </div>

      <h2 className="mb-1 font-display text-lg font-bold uppercase">Animated looks</h2>
      <p className="mb-3 text-sm text-muted">Every piece on its own. You can also win each of these on the KOBA Astro wheel, free.</p>
      <div className="mb-10 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {shop.looks.map((i) => (
          <article key={i.id} className="flex flex-col items-center gap-2 rounded-[18px] border border-white/10 bg-[#0b1638]/70 p-3 text-center">
            <ShopSwatch look={i.looks[0] as Look} />
            <div>
              <h3 className="font-display text-sm font-bold text-white">{i.name}</h3>
              <p className="text-[11.5px] text-muted">
                {KIND[i.looks[0]!.kind]} · {i.blurb}
              </p>
            </div>
            <div className="mt-auto">{buy(i)}</div>
          </article>
        ))}
      </div>

      <section id="creators" className="scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold uppercase">Creator cosmetics</h2>
            <p className="text-sm text-muted">Made by KOBA creators and checked by KOBA staff. Every sale pays the creator.</p>
          </div>
          <Link href="/shop/create" className="btn-ghost min-h-11 px-4">
            Sell your own
          </Link>
        </div>
        {creations.length ? (
          <div className="mb-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {creations.map((c) => {
              const mine = c.creatorId === s?.userId;
              const have = mine || creatorOwned.has(c.id);
              const maker = makers.get(c.creatorId);
              return (
                <article key={c.id} className="flex flex-col gap-3 rounded-[22px] border border-white/10 bg-[#0b1638]/70 p-3">
                  <CreatorPreview kind={c.kind} image={`/api/cosmetics/${c.id}/image`} name={name} avatar={avatar} />
                  <div className="px-1">
                    <h3 className="font-display text-lg font-bold text-white">{c.name}</h3>
                    <p className="text-xs text-muted">
                      {CREATOR_SPECS[c.kind as keyof typeof CREATOR_SPECS]?.label ?? "Look"} by {maker ? `@${maker.handle}` : "a KOBA creator"}
                      {c.description ? ` · ${c.description}` : ""}
                    </p>
                  </div>
                  <div className="mt-auto px-1 pb-1">
                    {have ? (
                      <span className="inline-flex min-h-11 items-center rounded-full bg-white/10 px-4 font-display font-bold text-soft">{mine ? "Yours" : "Owned"}</span>
                    ) : !sales.ok ? (
                      <span className="inline-flex min-h-11 items-center rounded-full bg-white/10 px-4 font-display font-bold text-soft">{usd(c.priceCents)}</span>
                    ) : (
                      <form action={buyCreatorAction.bind(null, c.id)}>
                        <PendingButton pending="Opening checkout…" className="btn-go min-h-11 px-4">
                          {s ? `Buy for ${usd(c.priceCents)}` : `Sign in to buy · ${usd(c.priceCents)}`}
                        </PendingButton>
                      </form>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="card mb-10 text-sm text-soft">No creator looks yet. Be the first: upload an avatar decoration or a card background, and it goes on sale once staff approve it.</p>
        )}
      </section>

      <p className="mt-6 text-xs text-muted">
        Paid in real money through Stripe. KOBA coins can&apos;t be used for cosmetics. Creators get their share by Stripe transfer (KOBA keeps 2.5% from verified creators, 3.5% from others). Looks you buy are yours for good. Astro pass looks, streak rewards and the jackpot confetti aren&apos;t sold: they&apos;re earned.
      </p>
    </PublicShell>
  );
}
