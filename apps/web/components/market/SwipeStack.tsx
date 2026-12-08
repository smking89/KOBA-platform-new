"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { saved } from "@/lib/cart";
import { BuyButtons } from "./BuyButtons";

export interface SwipeKit {
  id: string;
  title: string;
  image: string;
  price: string;
  seller: string;
  server: string;
  hashtags: string[];
  sales: number;
  itemCount: number;
}

const THRESHOLD = 110;

/**
 * Rivals-style card stack: swipe right (or press the heart, or the right arrow key) to save a kit,
 * swipe left to skip. Buy now and Add to cart sit on the card.
 */
export function SwipeStack({ kits }: { kits: SwipeKit[] }) {
  const [i, setI] = useState(0);
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState<0 | 1 | -1>(0);
  const [savedN, setSavedN] = useState(0);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const kit = kits[i];

  useEffect(() => setSavedN(saved.ids().length), []);

  const decide = useCallback(
    (dir: 1 | -1) => {
      if (!kit || leaving) return;
      if (dir === 1) {
        saved.add(kit.id);
        setSavedN(saved.ids().length);
      }
      setLeaving(dir);
      window.setTimeout(() => {
        setI((n) => n + 1);
        setDx(0);
        setLeaving(0);
      }, 220);
    },
    [kit, leaving],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      if (e.key === "ArrowRight") decide(1);
      if (e.key === "ArrowLeft") decide(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [decide]);

  if (!kit) {
    return (
      <div className="card mx-auto max-w-sm space-y-3 text-center">
        <Icon name="check" size={40} className="mx-auto text-koba-green" />
        <p className="font-display text-lg font-bold">You've seen every kit</p>
        <p className="text-sm text-soft">{savedN ? `${savedN} saved. Find them in your cart.` : "Nothing saved yet."}</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost" onClick={() => setI(0)}>
            <Icon name="reset" size={18} /> Start over
          </button>
          <Link href="/market/cart#saved" className="btn-primary">
            <Icon name="heart" size={18} /> Saved
          </Link>
        </div>
      </div>
    );
  }

  const x = leaving ? leaving * 600 : dx;
  const hint = x > 40 ? "save" : x < -40 ? "skip" : null;
  const next = kits[i + 1];

  return (
    <div className="mx-auto grid max-w-sm gap-3">
      <p className="text-center text-xs text-muted" aria-live="polite">
        Kit {i + 1} of {kits.length}. Swipe right to save, left to skip.
      </p>
      <div className="relative w-full select-none">
        {next ? (
          <div className="card absolute inset-0 scale-[0.95] opacity-60" aria-hidden>
            <img src={next.image} alt="" className="aspect-[1200/630] w-full rounded-xl bg-[#101a45] object-cover" />
          </div>
        ) : null}
        <article
          key={kit.id}
          className="card relative flex touch-pan-y flex-col gap-3"
          style={{
            transform: `translateX(${x}px) rotate(${x / 18}deg)`,
            transition: start.current && !leaving ? "none" : "transform 220ms ease-out",
          }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button,a")) return;
            start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (start.current?.id === e.pointerId) setDx(e.clientX - start.current.x);
          }}
          onPointerUp={() => {
            start.current = null;
            if (dx > THRESHOLD) decide(1);
            else if (dx < -THRESHOLD) decide(-1);
            else setDx(0);
          }}
          onPointerCancel={() => {
            start.current = null;
            setDx(0);
          }}
          aria-label={`${kit.title}, ${kit.price}`}
        >
          {hint ? (
            <span
              className={`absolute top-[18%] z-10 rounded-lg bg-[#050d22]/70 border-2 px-3 py-1 font-display text-xl font-bold uppercase ${hint === "save" ? "left-6 -rotate-12 border-koba-green text-koba-green" : "right-6 rotate-12 border-koba-red text-koba-red"}`}
            >
              {hint}
            </span>
          ) : null}
          <img src={kit.image} alt={`${kit.title} kit`} width={1200} height={630} draggable={false} className="aspect-[1200/630] w-full rounded-xl bg-[#101a45] object-cover" />
          <div className="min-w-0">
            <Link href={`/market/${kit.id}`} className="font-display text-xl font-bold leading-tight hover:underline">
              {kit.title}
            </Link>
            <p className="mt-0.5 truncate text-xs text-muted">
              @{kit.seller} · {kit.server}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {kit.hashtags.map((h) => (
                <span key={h} className="text-xs text-koba-gold">
                  #{h}
                </span>
              ))}
            </div>
            <p className="mt-2 text-xs text-soft">
              {kit.itemCount} {kit.itemCount === 1 ? "item" : "items"} · {kit.sales} sold
            </p>
          </div>
          <div className="flex items-center justify-between">
            <span className="stat-value text-2xl">{kit.price}</span>
            <Link href={`/market/${kit.id}`} className="text-sm text-soft underline">
              Details
            </Link>
          </div>
          <BuyButtons id={kit.id} />
        </article>
      </div>
      <div className="flex items-center justify-center gap-6 pt-1">
        <button type="button" onClick={() => decide(-1)} className="grid size-14 place-items-center rounded-full border border-white/15 bg-[#141d40]" aria-label="Skip">
          <Icon name="close" size={26} />
        </button>
        <button type="button" onClick={() => decide(1)} className="grid size-16 place-items-center rounded-full border border-white/15 bg-[#141d40]" aria-label="Save">
          <Icon name="heart" size={30} />
        </button>
      </div>
    </div>
  );
}
