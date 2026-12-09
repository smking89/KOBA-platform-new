import Link from "next/link";
import { API_ENDPOINTS, RATE_LIMITS, WEBHOOK_EVENTS } from "@kobabot/core/developer-catalog";
import { Icon, type IconName } from "@/components/Icon";
import { Big } from "@/components/Big";
import { Code, DevShell } from "@/components/dev/DevShell";
import { apiBase, devUrl } from "@/lib/dev-url";
import { OFFICIAL_APPS } from "@/lib/official-apps";

const CARDS: { href: string; icon: IconName; title: string; text: string }[] = [
  { href: "/apps", icon: "key", title: "Get an API key", text: "Sign in with Discord, make an app, pick scopes. Keys are shown once." },
  { href: "/reference", icon: "code", title: "API reference", text: "Every endpoint, with a Try it panel that calls the API for real." },
  { href: "/webhooks", icon: "webhook", title: "Webhooks", text: "Kills, purchases and more, signed and retried, sent to your server." },
  { href: "/oauth", icon: "lock", title: "Login with KOBA", text: "Let players sign in to your site with their KOBA account." },
  { href: "/sdks", icon: "terminal", title: "SDKs", text: "Small JavaScript and Python clients with typed responses." },
  { href: "/docs#sandbox", icon: "shield", title: "Sandbox", text: "kb_test_ keys return test data and never change a real server." },
];

export default function DevHome() {
  return (
    <DevShell active="/" title="Developers">
      <section className="card mb-4 space-y-3 text-center">
        <Big className="text-4xl sm:text-5xl">Build on KOBA</Big>
        <p className="mx-auto max-w-xl text-soft">Maps, rankings, the marketplace, servers and the console item catalog, for your Discord bot, website or stream overlay.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href={devUrl("/apps")} className="btn-primary">
            <Icon name="key" size={18} /> Get a key
          </Link>
          <Link href={devUrl("/docs")} className="btn-ghost">Quickstart</Link>
        </div>
      </section>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {CARDS.map((c) => (
          <Link key={c.href} href={devUrl(c.href)} className="card group space-y-1.5 hover:border-white">
            <p className="flex items-center gap-2 font-display text-lg font-bold">
              <Icon name={c.icon} size={22} className="text-white" /> {c.title}
            </p>
            <p className="text-sm text-soft">{c.text}</p>
          </Link>
        ))}
      </div>
      <section className="mb-4 space-y-2">
        <div className="flex items-end justify-between gap-2">
          <h2 className="font-display text-lg font-bold title-shadow">Official apps</h2>
          <Link href={devUrl("/official")} className="text-sm font-semibold text-soft hover:text-white">See all</Link>
        </div>
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
          {OFFICIAL_APPS.filter((a) => a.isNew).map((a) => (
            <Link key={a.slug} href={devUrl(`/official/${a.slug}`)} className="card w-64 shrink-0 snap-start space-y-1.5 hover:border-white sm:w-auto">
              <p className="flex items-center gap-2 font-display text-lg font-bold">
                <Icon name={a.icon} size={22} className="text-white" /> {a.name}
              </p>
              <p className="text-sm text-soft">{a.tagline}</p>
            </Link>
          ))}
        </div>
      </section>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        <Code label="Your first call">{`curl ${apiBase()}/v1/rankings?limit=3 \\\n  -H "Authorization: Bearer kb_live_..."`}</Code>
        <section className="card text-sm text-soft">
          <h2 className="mb-2 font-display text-lg font-bold text-white">At a glance</h2>
          <ul className="space-y-1.5">
            <li><b className="text-white">{API_ENDPOINTS.length}</b> endpoints across maps, catalog, rankings, marketplace and servers</li>
            <li><b className="text-white">{WEBHOOK_EVENTS.filter((e) => e.live && e.id !== "ping").length}</b> live webhook events, more as features ship</li>
            <li>Free: <b className="text-white">{RATE_LIMITS.free}</b> requests a minute. Pro server: <b className="text-white">{RATE_LIMITS.pro}</b>. Max server: <b className="text-white">{RATE_LIMITS.max}</b>.</li>
            <li>Server owners approve any app that wants to change their server or read its events.</li>
          </ul>
        </section>
      </div>
    </DevShell>
  );
}
