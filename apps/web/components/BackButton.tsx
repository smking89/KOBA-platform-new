"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { parentPath } from "./site-links";

/** A back arrow to the page above this one. It is a real link, so it works when someone opens a page straight from Discord. */
export function BackButton({ className = "" }: { className?: string }) {
  const to = parentPath(usePathname());
  if (!to) return null;
  return (
    <Link href={to} aria-label="Back" title="Back" className={`grid size-10 shrink-0 place-items-center rounded-full text-white hover:bg-white/10 ${className}`}>
      <Icon name="back" size={24} />
    </Link>
  );
}
