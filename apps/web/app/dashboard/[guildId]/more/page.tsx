import Link from "next/link";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/Form";
import { LINKS, TOOLS } from "@/components/nav-links";

export const metadata = { title: "More" };

export default async function More({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  return (
    <>
      <PageHeader title="More" />
      <ul className="card divide-y divide-line p-0 md:p-0">
        {LINKS.filter((l) => !l.tab).map((l) => (
          <li key={l.href}>
            <Link href={`/dashboard/${guildId}${l.href}`} className="flex min-h-16 items-center gap-4 px-4 hover:bg-surface-2">
              <span className="grid size-11 shrink-0 place-items-center text-white">
                <Icon name={l.icon} size={28} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{l.label}</span>
                {l.hint ? <span className="block text-xs text-muted">{l.hint}</span> : null}
              </span>
              <Icon name="next" size={20} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      <ul className="card mt-3 divide-y divide-line p-0 md:p-0">
        {[
          { href: "/dashboard", label: "Switch server", hint: "Pick another Discord server", icon: "servers" as const },
          { href: "/", label: "KOBA home", hint: "Market, kits, maps, tools and wiki", icon: "home" as const },
        ].map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex min-h-16 items-center gap-4 px-4 hover:bg-surface-2">
              <span className="grid size-11 shrink-0 place-items-center text-white">
                <Icon name={l.icon} size={28} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{l.label}</span>
                <span className="block text-xs text-muted">{l.hint}</span>
              </span>
              <Icon name="next" size={20} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      <h2 className="stat-label mt-6 mb-2 px-1 text-koba-gold">Free tools</h2>
      <ul className="card divide-y divide-line p-0 md:p-0">
        {TOOLS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="flex min-h-16 items-center gap-4 px-4 hover:bg-surface-2">
              <span className="grid size-11 shrink-0 place-items-center text-white">
                <Icon name={t.icon} size={28} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t.title}</span>
                <span className="block text-xs text-muted">{t.text}</span>
              </span>
              <Icon name="next" size={20} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
