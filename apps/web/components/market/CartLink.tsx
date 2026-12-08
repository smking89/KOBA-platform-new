"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { cart, onCartChange } from "@/lib/cart";

/** Cart button with the number of kits in it. */
export function CartLink() {
  const [n, setN] = useState(0);
  useEffect(() => onCartChange(() => setN(cart.ids().length)), []);
  return (
    <Link href="/market/cart" className="btn-ghost relative" aria-label={`Cart, ${n} ${n === 1 ? "kit" : "kits"}`}>
      <Icon name="cart" size={18} active={n > 0} /> Cart
      {n > 0 ? <span className="ml-1 rounded-full bg-white px-1.5 text-xs font-bold text-[#050d22]">{n}</span> : null}
    </Link>
  );
}
