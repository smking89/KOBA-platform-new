import type { IconName } from "./Icon";
import { LINKS } from "./nav-links";

/** The public KOBA sections. Shown in the site header, the landing page, the dashboard and every footer. */
export const SITE_LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/market", label: "Market", icon: "market" },
  { href: "/kits", label: "Kit builder", icon: "kit" },
  { href: "/maps", label: "Maps", icon: "map" },
  { href: "/tools", label: "Tools", icon: "toolbox" },
  { href: "/me/messages", label: "Messages", icon: "dm" },
  { href: "/wiki", label: "Wiki", icon: "book" },
];

/** Paths that are only part of a longer address and have no page of their own. */
const NOT_PAGES = [/^\/market\/(order|checkout)$/, /^\/dashboard\/[^/]+\/shops\/[^/]+\/items$/, /^\/me$/, /^\/me\/\d+$/, /^\/(c|p|s)$/];
const MORE = LINKS.filter((l) => !l.tab).map((l) => l.href);

/** Where the back button goes from a page: the page above it, never off the site. Null on the home page. */
export function parentPath(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return null;
  // Dashboard pages under More go back to More, like the phone tab bar.
  const g = path.match(/^\/dashboard\/([^/]+)(\/[^/]+)$/);
  if (g && MORE.includes(g[2]!)) return `/dashboard/${g[1]}/more`;
  let p = path;
  do p = p.slice(0, p.lastIndexOf("/")) || "/";
  while (p !== "/" && NOT_PAGES.some((r) => r.test(p)));
  return p;
}
