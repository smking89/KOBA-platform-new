import Link from "next/link";
import { Icon } from "@/components/Icon";
import { TOOLS } from "@/components/nav-links";
import { PublicShell } from "@/components/PublicShell";

export const metadata = { title: "Free Rust Console tools · KOBA", description: "Free tools for Rust Console Edition server owners: kit builder, text styler, seed generator, terrain settings and log parser." };


export default function Tools() {
  return (
    <PublicShell active="/tools">
      <h1 className="font-display text-2xl font-bold title-shadow">Free tools</h1>
      <p className="mb-4 text-sm text-soft">For Rust Console Edition server owners. No login needed.</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {TOOLS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="card flex h-full gap-3">
              <Icon name={t.icon} size={28} className="shrink-0 text-white" />
              <span>
                <span className="block font-display text-lg font-bold">{t.title}</span>
                <span className="text-sm text-soft">{t.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </PublicShell>
  );
}
