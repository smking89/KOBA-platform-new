import { notFound } from "next/navigation";
import { RATE_LIMITS, UserError, effectivePlan, hasPaidPlan, ownedApp, prisma, usageFor } from "@kobabot/core";
import { API_SCOPES, OWNER_SCOPES, WEBHOOK_EVENTS } from "@kobabot/core/developer-catalog";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Field } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { Code, DevShell, Pill, Section } from "@/components/dev/DevShell";
import { SecretForm } from "@/components/dev/SecretForm";
import { requireDevSession } from "@/lib/dev-session";
import { devUrl } from "@/lib/dev-url";
import {
  createKeyAction,
  createWebhookAction,
  deleteAppAction,
  deleteWebhookAction,
  requestGrantAction,
  revokeKeyAction,
  rotateKeyAction,
  rotateSecretAction,
  testWebhookAction,
  updateAppAction,
} from "../actions";
import { Select } from "@/components/Select";

export const metadata = { title: "App" };

const when = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never");
const SAVED: Record<string, string> = { "1": "Saved.", revoked: "Key revoked. Calls with it now get 401.", requested: "Request sent. The owner sees it in their dashboard.", ping: "Test event queued; it arrives within 30 seconds." };

export default async function AppPage({ params, searchParams }: { params: Promise<{ appId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { appId } = await params;
  const { saved, error } = await searchParams;
  const s = await requireDevSession(`/apps/${appId}`);
  const app = await ownedApp(s.userId, appId).catch((e) => (e instanceof UserError ? null : Promise.reject(e)));
  if (!app) notFound();
  const [keys, grants, hooks, deliveries, usage, guilds] = await Promise.all([
    prisma.apiKey.findMany({ where: { appId }, orderBy: [{ revokedAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }] }),
    prisma.appGrant.findMany({ where: { appId }, orderBy: { createdAt: "desc" } }),
    prisma.webhook.findMany({ where: { appId }, orderBy: { createdAt: "asc" } }),
    prisma.webhookDelivery.findMany({ where: { webhook: { appId } }, orderBy: { createdAt: "desc" }, take: 12 }),
    usageFor(appId),
    prisma.guild.findMany({ where: { id: { in: s.guildIds } }, select: { id: true, name: true, plan: true, planStatus: true, planLifetime: true } }),
  ]);
  const guildNames = new Map((await prisma.guild.findMany({ where: { id: { in: grants.map((g) => g.guildId) } }, select: { id: true, name: true } })).map((g) => [g.id, g.name]));
  const paidGuilds = guilds.filter(hasPaidPlan);
  const boost = guilds.find((g) => g.id === app.boostGuildId);
  const limit = boost && hasPaidPlan(boost) ? (effectivePlan(boost) === "max" ? RATE_LIMITS.max : RATE_LIMITS.pro) : RATE_LIMITS.free;
  const peak = Math.max(1, ...usage.byDay.map((d) => d.count + d.limited));
  const locked = app.status === "suspended";

  return (
    <DevShell active="/apps" title={app.name} intro={<>App id (also your OAuth client id): <code className="break-all text-white">{app.id}</code></>}>
      {locked ? (
        <p role="alert" className="card mb-3 border-koba-red text-sm">
          KOBA staff suspended this app: {app.suspendedReason}. Its keys get 403 and nothing can be changed. Contact support to appeal.
        </p>
      ) : null}
      {saved ? <p className="card mb-3 flex items-center gap-2 text-sm"><Icon name="check" size={18} /> {SAVED[saved] ?? "Saved."}</p> : null}
      {error ? <p role="alert" className="card mb-3 flex items-center gap-2 text-sm"><Icon name="warning" size={18} /> {error}</p> : null}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        <Section title="API keys">
          <ul className="divide-y divide-line">
            {keys.length ? null : <li className="py-2 text-muted">No keys yet.</li>}
            {keys.map((k) => (
              <li key={k.id} className={`space-y-1.5 py-2.5 ${k.revokedAt ? "opacity-50" : ""}`}>
                <p className="flex flex-wrap items-center gap-2">
                  <b className="text-white">{k.name}</b>
                  <code className="text-xs">{k.prefix}…</code>
                  {k.sandbox ? <Pill tone="gold">sandbox</Pill> : <Pill tone="green">live</Pill>}
                  {k.revokedAt ? <Pill>revoked</Pill> : null}
                </p>
                <p className="flex flex-wrap gap-1">{k.scopes.map((sc) => <Pill key={sc}>{sc}</Pill>)}</p>
                <p className="text-xs text-muted">Made {when(k.createdAt)} · last used {when(k.lastUsedAt)}</p>
                {!k.revokedAt && !locked ? (
                  <div className="flex flex-wrap gap-2">
                    <SecretForm action={rotateKeyAction.bind(null, appId, k.id)} submit="Rotate" quiet />
                    <form action={revokeKeyAction.bind(null, appId, k.id)}>
                      <ConfirmButton className="btn-ghost min-h-10 px-4 text-sm" message="Revoke this key? Apps using it stop working right away.">Revoke</ConfirmButton>
                    </form>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {!locked ? (
            <SecretForm action={createKeyAction.bind(null, appId)} submit="Make key" className="border-t border-line pt-3">
              <Field label="Key name">
                <input name="name" maxLength={40} placeholder="Production" className="field" />
              </Field>
              <fieldset>
                <legend className="mb-1.5 text-sm font-semibold text-white">Scopes</legend>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {API_SCOPES.map((sc) => (
                    <label key={sc.id} className="flex items-start gap-2 text-xs">
                      <input type="checkbox" name="scopes" value={sc.id} defaultChecked={!sc.needsOwner} className="mt-0.5 accent-white" />
                      <span>
                        <code className="text-white">{sc.id}</code> {sc.hint}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="sandbox" className="accent-white" /> Sandbox key (test data, no real changes)
              </label>
            </SecretForm>
          ) : null}
        </Section>

        <Section title="Usage, last 14 days">
          <p>
            <b className="text-white">{usage.total.toLocaleString("en-US")}</b> calls · limit <b className="text-white">{limit}</b> a minute
            {boost && hasPaidPlan(boost) ? ` (from ${boost.name})` : ""}
          </p>
          <div className="flex h-32 items-end gap-1" role="img" aria-label="Calls per day">
            {usage.byDay.map((d) => (
              <div key={d.day} className="flex flex-1 flex-col justify-end" title={`${d.day}: ${d.count} calls, ${d.limited} rate limited`}>
                {d.limited ? <div className="rounded-t-sm bg-koba-red" style={{ height: `${(d.limited / peak) * 100}%` }} /> : null}
                <div className={`bg-koba-gold ${d.limited ? "" : "rounded-t-sm"}`} style={{ height: `${Math.max(d.count ? 3 : 1, (d.count / peak) * 100)}%` }} />
              </div>
            ))}
          </div>
          <p className="flex justify-between text-xs text-muted">
            <span>{usage.byDay[0]?.day}</span>
            <span className="flex gap-3">
              <span className="text-koba-gold">calls</span>
              <span className="text-koba-red">rate limited</span>
            </span>
            <span>today</span>
          </p>
          {usage.byRoute.length ? (
            <ul className="space-y-1 text-xs">
              {usage.byRoute.map(([route, n]) => (
                <li key={route} className="flex justify-between gap-2">
                  <code>{route}</code>
                  <span className="text-white">{n.toLocaleString("en-US")}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Section>

        <Section title="Server access">
          <p>To change a server or get its events, the server&apos;s owner must approve your app.</p>
          <ul className="divide-y divide-line">
            {grants.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2 py-2">
                <b className="text-white">{guildNames.get(g.guildId) ?? g.guildId}</b>
                {g.scopes.map((sc) => <Pill key={sc}>{sc}</Pill>)}
                <Pill tone={g.status === "approved" ? "green" : g.status === "pending" ? "gold" : "plain"}>{g.status}</Pill>
              </li>
            ))}
          </ul>
          {!locked ? (
            <form action={requestGrantAction.bind(null, appId)} className="space-y-2 border-t border-line pt-3">
              <Field label="Discord server id" hint="Right-click the server in Discord, Copy Server ID (developer mode on).">
                <input name="guildId" required pattern="\d{1,25}" inputMode="numeric" className="field" />
              </Field>
              <div className="flex flex-wrap gap-3 text-sm">
                {API_SCOPES.filter((sc) => OWNER_SCOPES.includes(sc.id)).map((sc) => (
                  <label key={sc.id} className="flex items-center gap-2">
                    <input type="checkbox" name="scopes" value={sc.id} defaultChecked className="accent-white" /> {sc.label}
                  </label>
                ))}
              </div>
              <button className="btn-ghost min-h-10 px-4 text-sm">Ask the owner</button>
            </form>
          ) : null}
        </Section>

        <Section title="Webhooks">
          <ul className="divide-y divide-line">
            {hooks.map((h) => (
              <li key={h.id} className="space-y-1.5 py-2.5">
                <code className="block break-all text-white">{h.url}</code>
                <p className="flex flex-wrap gap-1">{h.events.map((e) => <Pill key={e}>{e}</Pill>)}{h.guildIds.length ? <Pill tone="gold">follows {h.guildIds.length} server{h.guildIds.length === 1 ? "" : "s"}</Pill> : null}</p>
                {!locked ? (
                  <div className="flex flex-wrap gap-2">
                    <form action={testWebhookAction.bind(null, appId, h.id)}>
                      <button className="btn-ghost min-h-9 px-3 text-xs">Send test</button>
                    </form>
                    <form action={deleteWebhookAction.bind(null, appId, h.id)}>
                      <ConfirmButton className="btn-ghost min-h-9 px-3 text-xs" message="Delete this webhook?">Delete</ConfirmButton>
                    </form>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {!locked ? (
            <SecretForm action={createWebhookAction.bind(null, appId)} submit="Add webhook" className="border-t border-line pt-3">
              <Field label="HTTPS URL" hint="A Discord channel webhook link gets a ready-made Discord message instead of JSON.">
                <input name="url" type="url" required placeholder="https://your.site/koba-hook" className="field" />
              </Field>
              <Field label="Servers to follow for wipes (optional)" hint="Discord server ids, separated by commas. Wipes are public, so these need no approval.">
                <input name="follow" placeholder="123456789012345678, …" className="field" />
              </Field>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {WEBHOOK_EVENTS.filter((e) => e.id !== "ping").map((e) => (
                  <label key={e.id} className="flex items-start gap-2 text-xs">
                    <input type="checkbox" name="events" value={e.id} defaultChecked={e.live} className="mt-0.5 accent-white" />
                    <span>
                      <code className="text-white">{e.id}</code> {e.live ? "" : "(soon) "}
                      {e.label}
                    </span>
                  </label>
                ))}
              </div>
            </SecretForm>
          ) : null}
          {deliveries.length ? (
            <div className="border-t border-line pt-3">
              <p className="mb-1 text-xs font-bold tracking-wide text-koba-gold uppercase">Recent deliveries</p>
              <ul className="space-y-1 text-xs">
                {deliveries.map((d) => (
                  <li key={d.id} className="flex flex-wrap justify-between gap-2">
                    <span>
                      <code className="text-white">{d.event}</code> · {when(d.createdAt)}
                    </span>
                    <span className={d.status === "ok" ? "text-[#3ddc84]" : d.status === "failed" ? "text-koba-red" : "text-koba-gold"}>
                      {d.status} {d.lastCode ? `(${d.lastCode})` : d.lastError ? `(${d.lastError})` : ""} · try {d.attempts}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Section>

        <Section title="Login with KOBA">
          <p>Client id: <code className="break-all text-white">{app.id}</code>. {app.clientSecretHash ? "This app has a client secret." : "No client secret yet (PKCE only)."}</p>
          {!locked ? <SecretForm action={rotateSecretAction.bind(null, appId)} submit={app.clientSecretHash ? "Make a new client secret" : "Make a client secret"} /> : null}
          <Code>{`${devUrl("/oauth")}  (how it works)`}</Code>
        </Section>

        <Section title="Settings">
          <form action={updateAppAction.bind(null, appId)} className="space-y-3">
            <Field label="Name">
              <input name="name" defaultValue={app.name} required minLength={2} maxLength={40} className="field" disabled={locked} />
            </Field>
            <Field label="What it does">
              <textarea name="description" defaultValue={app.description} maxLength={300} rows={2} className="field" disabled={locked} />
            </Field>
            <Field label="Website">
              <input name="website" type="url" defaultValue={app.website ?? ""} className="field" disabled={locked} />
            </Field>
            <Field label="Login with KOBA redirect URLs" hint="One per line. Must match exactly. https, or http://localhost for testing.">
              <textarea name="redirectUris" defaultValue={app.redirectUris.join("\n")} rows={2} className="field font-mono text-xs" disabled={locked} />
            </Field>
            <Field label="Higher rate limit" hint={paidGuilds.length ? `Link a Pro (${RATE_LIMITS.pro}/min) or Max (${RATE_LIMITS.max}/min) server you manage.` : "Servers you manage on Pro or Max can lift this app's limit."}>
              <Select name="boostGuildId" defaultValue={app.boostGuildId ?? ""} className="field" disabled={locked}>
                <option value="">Free ({RATE_LIMITS.free}/min)</option>
                {paidGuilds.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({effectivePlan(g) === "max" ? RATE_LIMITS.max : RATE_LIMITS.pro}/min)
                  </option>
                ))}
              </Select>
            </Field>
            {!locked ? <button className="btn-primary min-h-10 px-4 text-sm">Save</button> : null}
          </form>
          <form action={deleteAppAction.bind(null, appId)} className="border-t border-line pt-3">
            <ConfirmButton className="btn-ghost min-h-10 px-4 text-sm" message="Delete this app, its keys and webhooks? This can't be undone.">Delete app</ConfirmButton>
          </form>
        </Section>
      </div>
    </DevShell>
  );
}
