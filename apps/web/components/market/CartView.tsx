"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { checkoutAction } from "@/app/market/actions";
import { Icon } from "@/components/Icon";
import { cart, onCartChange, saved } from "@/lib/cart";

interface Card {
  id: string;
  title: string;
  priceCents: number;
  currency: string;
  price: string;
  seller: string;
  image: string;
}

function total(cards: Card[]) {
  if (!cards.length) return "";
  const c = cards[0]!.currency;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: c.toUpperCase() }).format(cards.reduce((n, x) => n + x.priceCents, 0) / 100);
  } catch {
    return (cards.reduce((n, x) => n + x.priceCents, 0) / 100).toFixed(2);
  }
}

/** The cart (or one kit for Buy now), saved kits, and checkout with the buyer's gamertag. */
export function CartView({ only, error }: { only?: string; error?: string }) {
  const [cartIds, setCartIds] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [cards, setCards] = useState<Record<string, Card>>({});
  const [loaded, setLoaded] = useState(false);
  const [gamertag, setGamertag] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    setGamertag(localStorage.getItem("koba.gamertag") ?? "");
    return onCartChange(() => {
      setCartIds(cart.ids());
      setSavedIds(saved.ids());
    });
  }, []);

  const want = [...new Set([...(only ? [only] : []), ...cartIds, ...savedIds])].join(",");
  useEffect(() => {
    if (!want) return setLoaded(true);
    let live = true;
    fetch(`/api/market/cards?ids=${encodeURIComponent(want)}`)
      .then((r) => r.json())
      .then((d: { cards: Card[] }) => live && (setCards(Object.fromEntries(d.cards.map((c) => [c.id, c]))), setLoaded(true)))
      .catch(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [want]);

  const buying = (only ? [only] : cartIds).map((id) => cards[id]).filter((c): c is Card => !!c);
  const savedCards = savedIds.map((id) => cards[id]).filter((c): c is Card => !!c);
  const mixed = new Set(buying.map((c) => c.currency)).size > 1;

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <section className="card space-y-3">
        <h1 className="font-display text-xl font-bold">{only ? "Buy now" : "Your cart"}</h1>
        {error ? (
          <p className="rounded-lg border border-koba-red/50 p-2 text-sm" role="alert">
            {error}
          </p>
        ) : null}
        {!loaded ? <p className="text-sm text-muted">Loading…</p> : null}
        {loaded && !buying.length ? (
          <p className="text-sm text-muted">
            Nothing here yet. <Link href="/market" className="underline">Find kits</Link>
          </p>
        ) : null}
        <ul className="grid gap-2">
          {buying.map((c) => (
            <li key={c.id} className="flex items-center gap-3">
              <img src={c.image} alt="" className="aspect-[1200/630] w-24 shrink-0 rounded-lg bg-[#101a45] object-cover" />
              <div className="min-w-0 flex-1">
                <Link href={`/market/${c.id}`} className="block truncate font-bold">
                  {c.title}
                </Link>
                <p className="text-xs text-muted">@{c.seller}</p>
              </div>
              <span className="font-display font-bold">{c.price}</span>
              {only ? null : (
                <button type="button" onClick={() => cart.remove(c.id)} className="grid size-10 place-items-center" aria-label={`Remove ${c.title}`}>
                  <Icon name="close" size={18} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {buying.length ? (
          <form
            className="space-y-3 border-t border-white/10 pt-3"
            action={(fd) => {
              localStorage.setItem("koba.gamertag", String(fd.get("gamertag") ?? ""));
              start(() => checkoutAction(buying.map((c) => c.id), only ? "buy" : "cart", fd));
            }}
          >
            <label className="block text-sm">
              Your gamertag
              <input name="gamertag" required minLength={2} maxLength={32} value={gamertag} onChange={(e) => setGamertag(e.target.value)} className="field mt-1" placeholder="Exactly as it shows in game" autoComplete="nickname" />
            </label>
            <p className="text-xs text-soft">Be online on the server after paying. Each kit is given to you by its server. If a kit can't be delivered within about an hour, that kit is refunded.</p>
            {mixed ? <p className="text-xs text-koba-gold">These kits are priced in different currencies. Check out one currency at a time.</p> : null}
            <div className="flex items-center justify-between">
              <span className="text-sm text-soft">Total</span>
              <span className="stat-value text-xl">{mixed ? "–" : total(buying)}</span>
            </div>
            <button className="btn-go w-full" disabled={pending || mixed}>
              <Icon name="lock" size={18} /> {pending ? "Opening Stripe…" : "Pay with Stripe"}
            </button>
          </form>
        ) : null}
      </section>

      <section id="saved" className="card space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold">
          <Icon name="heart" size={20} active={savedCards.length > 0} /> Saved kits
        </h2>
        {loaded && !savedCards.length ? <p className="text-sm text-muted">Swipe right on a kit to save it here.</p> : null}
        <ul className="grid gap-2">
          {savedCards.map((c) => (
            <li key={c.id} className="flex items-center gap-3">
              <img src={c.image} alt="" className="aspect-[1200/630] w-20 shrink-0 rounded-lg bg-[#101a45] object-cover" />
              <div className="min-w-0 flex-1">
                <Link href={`/market/${c.id}`} className="block truncate font-bold">
                  {c.title}
                </Link>
                <p className="text-xs text-muted">{c.price}</p>
              </div>
              <button type="button" onClick={() => cart.add(c.id)} disabled={cartIds.includes(c.id)} className="grid size-10 place-items-center" aria-label={`Add ${c.title} to cart`}>
                <Icon name={cartIds.includes(c.id) ? "check" : "cart"} size={18} active={cartIds.includes(c.id)} />
              </button>
              <button type="button" onClick={() => saved.remove(c.id)} className="grid size-10 place-items-center" aria-label={`Remove ${c.title} from saved`}>
                <Icon name="close" size={18} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
