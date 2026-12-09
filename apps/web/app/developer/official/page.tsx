import Link from "next/link";
import { Icon } from "@/components/Icon";
import { DevShell, Pill } from "@/components/dev/DevShell";
import { devUrl } from "@/lib/dev-url";
import { OFFICIAL_APPS } from "@/lib/official-apps";

export const metadata = { title: "Official apps" };

/** KOBA's own apps, built on the same public API and webhooks as everyone else's. */
export default function OfficialApps() {
  const built = OFFICIAL_APPS.filter((a) => a.kind === "Widget" || a.kind === "Webhook");
  const rest = OFFICIAL_APPS.filter((a) => !built.includes(a));
  return (
    <DevShell active="/official" title="Official apps" intro="Apps made by KOBA. The widgets and Wipe Alerts use only the public API and webhooks, and each one shows how it's built so you can make your own.">
      <h2 className="mb-2 font-display text-lg font-bold title-shadow">Ready to use</h2>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {built.map((a) => (
          <AppCard key={a.slug} a={a} />
        ))}
      </div>
      <h2 className="mb-2 font-display text-lg font-bold title-shadow">More from KOBA</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {rest.map((a) => (
          <AppCard key={a.slug} a={a} />
        ))}
      </div>
    </DevShell>
  );
}

function AppCard({ a }: { a: (typeof OFFICIAL_APPS)[number] }) {
  return (
    <Link href={devUrl(`/official/${a.slug}`)} className="card group flex flex-col gap-2 hover:border-white">
      <div className="flex items-center gap-2.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-line">
          <Icon name={a.icon} size={24} className="text-white" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg leading-tight font-bold">{a.name}</p>
          <p className="flex flex-wrap gap-1 pt-0.5">
            <Pill>{a.kind}</Pill>
            <Pill tone="green">Official</Pill>
            {a.isNew ? <Pill tone="gold">NEW</Pill> : null}
          </p>
        </div>
      </div>
      <p className="text-sm text-soft">{a.tagline}</p>
    </Link>
  );
}
