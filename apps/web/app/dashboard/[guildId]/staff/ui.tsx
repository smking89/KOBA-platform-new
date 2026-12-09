import Link from "next/link";
import { Icon } from "@/components/Icon";

export function money(cents: number, currency = "usd") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
}

export function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${minutes % 60}m` : `${minutes}m`;
}

export function StaffTabs({ guildId, active }: { guildId: string; active: "team" | "work" | "strikes" }) {
  const tabs = [
    { id: "team", href: `/dashboard/${guildId}/staff`, label: "Team and pay" },
    { id: "work", href: `/dashboard/${guildId}/staff/work`, label: "Rules and assignments" },
    { id: "strikes", href: `/dashboard/${guildId}/strikes`, label: "Strikes" },
  ];
  return (
    <nav className="mb-4 flex flex-wrap gap-2" aria-label="Staff sections">
      {tabs.map((t) => (
        <Link key={t.id} href={t.href} aria-current={t.id === active ? "page" : undefined} className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${t.id === active ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Notice({ saved, error, map }: { saved?: string; error?: string; map: Record<string, string> }) {
  return (
    <>
      {saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> {map[saved] ?? "Saved."}
        </p>
      ) : null}
      {error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {error}
        </p>
      ) : null}
    </>
  );
}

