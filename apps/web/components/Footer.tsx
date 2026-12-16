import Link from "next/link";
import { BRAND } from "@kobabot/core/brand";
import { SITE_LINKS } from "./site-links";

const FOOTER_LINKS = [{ href: "/", label: "Home" }, ...SITE_LINKS, { href: "/dashboard", label: "Dashboard" }];

export function Footer() {
  // Full addresses, so the links also work on developer.koba.games.
  const site = process.env.WEB_URL?.replace(/\/$/, "") ?? "";
  return (
    <footer className="space-y-1 py-6 text-center text-xs text-muted">
      <nav aria-label="KOBA pages" className="mb-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
        {FOOTER_LINKS.map((l) => (
          <Link key={l.href} href={site + l.href} className="inline-flex min-h-9 items-center font-semibold text-soft hover:text-white">
            {l.label}
          </Link>
        ))}
      </nav>
      <p>{BRAND.footer}</p>
      <p>KOBAbot is an unofficial fan project, not affiliated with or endorsed by Facepunch Studios. Rust item art © Facepunch Studios.</p>
    </footer>
  );
}
