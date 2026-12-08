"use client";
import { useState } from "react";
import { itemImageUrl } from "@kobabot/core/items";
import { Icon, type IconName } from "./Icon";

const SIZES = { sm: "size-8", md: "size-10", lg: "size-12", xl: "size-20", hero: "size-28" } as const;

/**
 * The real Rust picture for an item, looked up by shortname. If the picture can't load
 * (unknown or custom item, CDN down) it shows the category icon instead.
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
  const src = shortname ? itemImageUrl(shortname, iconUrl) : iconUrl;
  const [failed, setFailed] = useState<string | null>(null);
  const box = `${SIZES[size]} shrink-0 rounded-md`;
  if (src && failed !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} className={`${box} object-contain p-0.5`} />
    );
  }
  return (
    <span className={`${box} grid place-items-center text-white`} aria-hidden>
      <Icon name={(category ?? "misc") as IconName} size={size === "sm" ? 18 : size === "xl" ? 40 : size === "hero" ? 56 : 22} />
    </span>
  );
}
