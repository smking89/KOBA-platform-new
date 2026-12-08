"use client";

/** The marketplace cart and saved kits live in the browser: no sign-in needed to shop. */
const CART = "koba.cart.v1";
const SAVED = "koba.saved.v1";
const EVENT = "koba-cart";
export const MAX_CART = 10;

function read(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 50) : [];
  } catch {
    return [];
  }
}
function write(key: string, ids: string[]) {
  localStorage.setItem(key, JSON.stringify(ids));
  window.dispatchEvent(new Event(EVENT));
}

export const cart = {
  ids: () => read(CART),
  has: (id: string) => read(CART).includes(id),
  /** False when the cart is full. */
  add(id: string) {
    const ids = read(CART);
    if (ids.includes(id)) return true;
    if (ids.length >= MAX_CART) return false;
    write(CART, [...ids, id]);
    return true;
  },
  remove: (id: string) => write(CART, read(CART).filter((x) => x !== id)),
  clear: () => write(CART, []),
};

export const saved = {
  ids: () => read(SAVED),
  has: (id: string) => read(SAVED).includes(id),
  add: (id: string) => write(SAVED, [id, ...read(SAVED).filter((x) => x !== id)]),
  remove: (id: string) => write(SAVED, read(SAVED).filter((x) => x !== id)),
};

/** Runs fn now and whenever the cart or saved list changes (in this tab or another). */
export function onCartChange(fn: () => void) {
  fn();
  const h = () => fn();
  window.addEventListener(EVENT, h);
  window.addEventListener("storage", h);
  return () => {
    window.removeEventListener(EVENT, h);
    window.removeEventListener("storage", h);
  };
}
