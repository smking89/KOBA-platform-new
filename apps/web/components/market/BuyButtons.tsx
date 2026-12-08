"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { MAX_CART, cart, onCartChange } from "@/lib/cart";

/** Buy now and Add to cart, used on cards, the swipe stack and the kit page. */
export function BuyButtons({ id, compact = false }: { id: string; compact?: boolean }) {
  const router = useRouter();
  const [inCart, setInCart] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => onCartChange(() => setInCart(cart.has(id))), [id]);
  const size = compact ? "min-h-10 px-3 text-sm" : "";
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        className={`btn-ghost ${size}`}
        aria-pressed={inCart}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (inCart) return cart.remove(id);
          setFull(!cart.add(id));
        }}
      >
        <Icon name={inCart ? "check" : "cart"} size={18} active={inCart} />
        {inCart ? "In cart" : "Add to cart"}
      </button>
      <button
        type="button"
        className={`btn-go ${size}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          router.push(`/market/cart?only=${encodeURIComponent(id)}`);
        }}
      >
        <Icon name="buy" size={18} /> Buy now
      </button>
      {full ? <p className="col-span-2 text-xs text-koba-gold" role="status">Your cart holds up to {MAX_CART} kits.</p> : null}
    </div>
  );
}
