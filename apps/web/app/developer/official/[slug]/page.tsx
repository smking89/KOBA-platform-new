import Link from "next/link";
import { notFound } from "next/navigation";
import { followableServers, prisma } from "@kobabot/core";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Icon } from "@/components/Icon";
import { Code, DevShell, Pill, Section } from "@/components/dev/DevShell";
import { EmbedBuilder } from "@/components/dev/EmbedBuilder";
import { WipeAlertForm } from "@/components/dev/WipeAlertForm";
import { apiBase, devLogin, devUrl } from "@/lib/dev-url";
import { OFFICIAL_APPS, officialApp } from "@/lib/official-apps";
import { getSession } from "@/lib/session";
import { createWipeAlertAction, deleteWipeAlertAction, testWipeAlertAction } from "../actions";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return OFFICIAL_APPS.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const a = officialApp((await params).slug);
  return a ? { title: a.name, description: a.tagline } : {};
}

const web = () => (process.env.WEB_URL ?? "").replace(/\/$/, "");

/** One official app: what it does, try it or set it up, and how it's built. */
export default async function OfficialAppPage({ params }: { params: Promise<{ slug: string }> }) {
  const a = officialApp((await params).slug);
  if (!a) notFound();
  const base = web();
  const servers = a.slug === "live-map" || a.slug === "wipe-alerts" ? await followableServers() : [];
  // Servers with a map to show come first, so the preview opens on something real.
  const gameServers = servers
    .flatMap((g) => g.servers.map((s) => ({ value: s.id, label: g.servers.length > 1 || s.name === g.name ? `${g.name} · ${s.name}` : s.name, hasMap: s.hasMap })))
    .sort((a, b) => Number(b.hasMap) - Number(a.hasMap))
    .map(({ value, label }) => ({ value, label }));
  const openHref = a.open ? (a.open.href.startsWith("https://") ? a.open.href : a.open.href.startsWith("/reference") ? devUrl(a.open.href) : `${base}${a.open.href}`) : null;

  return (
    <DevShell active="/official" title={a.name}>
      <Link href={devUrl("/official")} className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm text-soft hover:text-white">
        <Icon name="back" size={18} /> Official apps
      </Link>
      <section className="card mb-4 space-y-3">
        <div className="flex items-start gap-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl border border-line">
            <Icon name={a.icon} size={30} className="text-white" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="font-display text-2xl leading-tight font-bold">{a.name}</h1>
            <p className="flex flex-wrap gap-1">
              <Pill>{a.kind}</Pill>
              <Pill tone="green">Official · made by KOBA</Pill>
              {a.isNew ? <Pill tone="gold">NEW</Pill> : null}
            </p>
          </div>
        </div>
        <p className="text-[15px] text-soft">{a.tagline}</p>
        {openHref ? (
          <a href={openHref} className="btn-primary inline-flex min-h-11 items-center gap-2 px-5" {...(openHref.startsWith("https://rivals") ? { target: "_blank", rel: "noopener" } : {})}>
            {a.open!.label} <Icon name="external" size={16} />
          </a>
        ) : null}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <aside className="min-w-0 space-y-4 xl:order-2">
          <Section title="What it does">
            {a.about.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <ul className="space-y-1.5">
              {a.features.map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Icon name="check" size={16} className="mt-0.5 shrink-0 text-koba-green" /> <span>{f}</span>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Built on">
            <p className="flex flex-wrap gap-1.5">
              {a.uses.map((u) => (
                <code key={u} className="rounded-lg border border-line px-2 py-1 text-[11px] text-white">
                  {u}
                </code>
              ))}
            </p>
            <Link href={devUrl("/reference")} className="inline-flex min-h-10 items-center text-sm font-semibold text-white underline">
              API reference
            </Link>
          </Section>
        </aside>
        <div className="min-w-0 space-y-4 xl:order-1">
          {a.slug === "live-map" ? (
            <Section title="Get the widget" id="get">
              <EmbedBuilder kind="map" web={base} servers={gameServers} />
            </Section>
          ) : null}
          {a.slug === "rankings" ? (
            <Section title="Get the widget" id="get">
              <EmbedBuilder kind="rankings" web={base} />
            </Section>
          ) : null}
          {a.slug === "wipe-alerts" ? <WipeAlertsSetup servers={servers} gameServers={gameServers} base={base} /> : null}

          <Section title={a.kind === "Product" ? "About" : "How it's built"} id="guide">
            <ol className="space-y-4">
              {a.guide({ api: apiBase(), web: base || "https://koba.games" }).map((s, i) => (
                <li key={s.title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
                  <span className="grid size-7 place-items-center rounded-full bg-koba-gold font-display text-sm font-bold text-koba-black">{i + 1}</span>
                  <div className="min-w-0 space-y-2">
                    <h3 className="font-bold text-white">{s.title}</h3>
                    <p>{s.text}</p>
                    {s.code ? <Code label={s.code.label}>{s.code.body}</Code> : null}
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        </div>

      </div>
    </DevShell>
  );
}

async function WipeAlertsSetup({ servers, gameServers, base }: { servers: Awaited<ReturnType<typeof followableServers>>; gameServers: { value: string; label: string }[]; base: string }) {
  const session = await getSession();
  const hooks = session
    ? await prisma.webhook.findMany({
        where: { app: { ownerId: session.userId }, events: { has: "server.wipe" }, NOT: { guildIds: { isEmpty: true } } },
        include: { deliveries: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, lastError: true, createdAt: true } } },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const names = new Map(servers.map((g) => [g.guildId, g.name]));
  const hostOf = (u: string) => {
    try {
      const x = new URL(u);
      return x.hostname.endsWith("discord.com") || x.hostname.endsWith("discordapp.com") ? "Discord channel" : x.hostname;
    } catch {
      return u;
    }
  };
  return (
    <>
      <Section title="Set up wipe alerts" id="get">
        {session ? (
          <WipeAlertForm action={createWipeAlertAction} servers={servers} />
        ) : (
          <div className="space-y-2">
            <p>Sign in with Discord to pick servers and where their wipes go.</p>
            <a href={devLogin("/official/wipe-alerts")} className="btn-primary inline-flex min-h-11 items-center px-5">
              Sign in to set up
            </a>
          </div>
        )}
      </Section>
      {hooks.length ? (
        <Section title="Your wipe alerts">
          <ul className="divide-y divide-line">
            {hooks.map((h) => {
              const last = h.deliveries[0];
              return (
                <li key={h.id} className="space-y-1.5 py-2.5">
                  <p className="font-semibold text-white">{hostOf(h.url)}</p>
                  <p className="text-xs">{h.guildIds.map((g) => names.get(g) ?? g).join(", ")}</p>
                  {last ? (
                    <p className="text-xs text-muted">
                      Last sent: {last.status === "ok" ? "delivered" : last.status === "pending" ? "sending" : `failed (${last.lastError ?? "error"})`}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <form action={testWipeAlertAction.bind(null, h.id)}>
                      <button className="btn-ghost min-h-9 px-3 text-xs">Send test</button>
                    </form>
                    <form action={deleteWipeAlertAction.bind(null, h.id)}>
                      <ConfirmButton className="btn-ghost min-h-9 px-3 text-xs" message="Stop these wipe alerts?">Stop</ConfirmButton>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted">Tests and alerts go out within about 30 seconds.</p>
        </Section>
      ) : null}
      <Section title="Wipe card for your site">
        <p>Want the current wipe on a web page instead? Use the wipe card.</p>
        <EmbedBuilder kind="wipe" web={base} servers={gameServers} />
      </Section>
    </>
  );
}
