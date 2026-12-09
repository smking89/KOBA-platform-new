import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Footer } from "@/components/Footer";
import { Icon, type IconName } from "@/components/Icon";
import { devLogin, devUrl } from "@/lib/dev-url";
import { getSession } from "@/lib/session";

export const DEV_NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Overview", icon: "home" },
  { href: "/docs", label: "Quickstart", icon: "book" },
  { href: "/reference", label: "API reference", icon: "code" },
  { href: "/webhooks", label: "Webhooks", icon: "webhook" },
  { href: "/oauth", label: "Login with KOBA", icon: "lock" },
  { href: "/sdks", label: "SDKs", icon: "terminal" },
  { href: "/official", label: "Official apps", icon: "verified" },
  { href: "/apps", label: "Your apps", icon: "key" },
];

/** developer.koba.games: Rivals-style top bar with a centred title, side menu on wide screens, tabs on phones. */
export async function DevShell({ active, title, intro, children, action }: { active: string; title: string; intro?: ReactNode; children: ReactNode; action?: ReactNode }) {
  const session = await getSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 bg-koba-black/80 backdrop-blur-md">
        <div className="mx-auto grid h-14 max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-4">
          <Link href={devUrl("/")} className="flex items-center gap-2 font-display font-bold">
            <Image src="/flame.png" alt="" width={30} height={30} />
            <span className="hidden sm:inline">KOBA Developers</span>
          </Link>
          <p className="truncate text-center font-display text-lg font-bold">{title}</p>
          <div className="flex justify-end text-sm">
            {session ? (
              <Link href={devUrl("/apps")} className="truncate font-semibold text-soft hover:text-white">{session.username}</Link>
            ) : (
              <a href={devLogin(active === "/" ? "/apps" : active)} className="font-semibold text-koba-gold hover:text-white">Sign in</a>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-4 pb-10">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[210px_minmax(0,1fr)]">
          <nav aria-label="Developer portal" className="-mx-4 flex gap-1 overflow-x-auto px-4 lg:sticky lg:top-18 lg:mx-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0">
            {DEV_NAV.map((t) => {
              const on = t.href === active;
              return (
                <Link key={t.href} href={devUrl(t.href)} aria-current={on ? "page" : undefined} className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold lg:rounded-xl ${on ? "text-koba-red" : "text-soft hover:text-white"}`}>
                  <Icon name={t.icon} size={18} active={on} className={on ? "" : "text-white"} />
                  {t.label}
                </Link>
              );
            })}
            <a href={`${process.env.WEB_URL ?? ""}/wiki`} className="flex min-h-10 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold text-soft hover:text-white lg:rounded-xl">
              <Icon name="book" size={18} className="text-white" /> KOBA wiki
            </a>
          </nav>
          <div className="min-w-0">
            {intro || action ? (
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                {intro ? <div className="max-w-prose flex-1 text-[15px] leading-relaxed text-soft">{intro}</div> : null}
                {action}
              </div>
            ) : null}
            {children}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export function Code({ children, label }: { children: string; label?: string }) {
  return (
    <figure className="min-w-0">
      {label ? <figcaption className="mb-1 text-xs font-bold tracking-wide text-koba-gold uppercase">{label}</figcaption> : null}
      <pre className="overflow-x-auto rounded-xl border border-line bg-[#0b1230] p-3 text-xs leading-relaxed text-[#dfe6ff]">
        <code>{children}</code>
      </pre>
    </figure>
  );
}

export function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="card scroll-mt-20 space-y-3 text-sm leading-relaxed text-soft">
      <h2 className="font-display text-lg font-bold text-white">{title}</h2>
      {children}
    </section>
  );
}

export function Pill({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "gold" | "green" }) {
  const c = tone === "gold" ? "border-koba-gold text-koba-gold" : tone === "green" ? "border-[#3ddc84] text-[#3ddc84]" : "border-line text-soft";
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${c}`}>{children}</span>;
}
