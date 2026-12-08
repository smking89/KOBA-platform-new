"use client";
import { useState } from "react";
import { itemImageUrls } from "@kobabot/core/items";
import { Icon, type IconName } from "./Icon";

const SIZES = { sm: "size-8", md: "size-10", lg: "size-12", xl: "size-20", hero: "size-28" } as const;

/**
 * The real Rust picture for an item, looked up by shortname. If one CDN refuses it tries the
 * next; if none load (unknown or custom item) it shows the category icon instead.
 */
export function ItemImage({
  shortname,
  category,
  iconUrl,
  size = "md",
}: {
  shortname?: string;
  category?: string;
  iconUrl?: string | null;
  size?: keyof typeof SIZES;
}) {
  const urls = shortname ? itemImageUrls(shortname, iconUrl) : iconUrl ? [iconUrl] : [];
  const key = urls.join("|");
  const [tried, setTried] = useState<{ key: string; n: number }>({ key, n: 0 });
  const n = tried.key === key ? tried.n : 0;
  const box = `${SIZES[size]} shrink-0 rounded-md`;
  const src = urls[n];
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img key={src} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setTried({ key, n: n + 1 })} className={`${box} object-contain p-0.5`} />
    );
  }
  return (
    <span className={`${box} grid place-items-center text-white`} aria-hidden>
      <Icon name={(category ?? "misc") as IconName} size={size === "sm" ? 18 : size === "xl" ? 40 : size === "hero" ? 56 : 22} />
    </span>
  );
}
