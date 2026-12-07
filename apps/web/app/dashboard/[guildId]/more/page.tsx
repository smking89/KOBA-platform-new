import Link from "next/link";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/Form";
import { LINKS } from "@/components/nav-links";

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
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-koba-red/15 text-koba-red">
                <Icon name={l.icon} size={24} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{l.label}</span>
                {l.hint ? <span className="block truncate text-xs text-muted">{l.hint}</span> : null}
              </span>
              <Icon name="next" size={20} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
