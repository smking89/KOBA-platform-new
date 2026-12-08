"use client";

import { useEffect } from "react";
import { cart } from "@/lib/cart";

/** After paying, takes the bought kits out of the cart. */
export function ClearCart({ ids }: { ids: string[] }) {
  useEffect(() => ids.forEach((id) => cart.remove(id)), [ids]);
  return null;
}
