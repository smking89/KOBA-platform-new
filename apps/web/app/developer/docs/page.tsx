import Link from "next/link";
import { API_SCOPES, RATE_LIMITS } from "@kobabot/core/developer-catalog";
import { Code, DevShell, Pill, Section } from "@/components/dev/DevShell";
import { apiBase, devUrl } from "@/lib/dev-url";

export const metadata = { title: "Quickstart" };

export default function Docs() {
  const base = apiBase();
  return (
    <DevShell active="/docs" title="Quickstart" intro="From zero to your first API call in a few minutes.">
      <div className="space-y-4">
        <Section title="1. Make an app and a key">
          <p>
            Sign in with Discord on <Link className="text-koba-gold underline" href={devUrl("/apps")}>Your apps</Link>, make an app, then make a key with the scopes you need. The full key
            is shown once: copy it into your server&apos;s environment, never into a web page or a public repo. KOBA stores only a hash of it.
          </p>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {API_SCOPES.map((s) => (
              <li key={s.id} className="flex items-start gap-2">
                <code className="text-koba-gold">{s.id}</code>
                <span>{s.hint}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="2. Call the API">
          <p>Send the key as a Bearer token. Every response is JSON, except map pictures (PNG).</p>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-3">
            <Code label="curl">{`curl "${base}/v1/rankings?limit=5" \\\n  -H "Authorization: Bearer $KOBA_KEY"`}</Code>
            <Code label="JavaScript">{`import { Koba } from "./koba.js";\n\nconst koba = new Koba(process.env.KOBA_KEY);\nconst { players } = await koba.rankings({ limit: 5 });`}</Code>
            <Code label="Python">{`from koba import Koba\n\nkoba = Koba(os.environ["KOBA_KEY"])\nplayers = koba.rankings(limit=5)["players"]`}</Code>
          </div>
        </Section>
        <Section title="Base URL and versions" id="versions">
          <p>
            All endpoints live under <code className="text-white">{base}/v1</code>. We add fields without notice, so ignore ones you don&apos;t know. Anything that would break your code
            goes in a new version, and the old one keeps working for at least 6 months.
          </p>
        </Section>
        <Section title="Rate limits" id="limits">
          <p>Limits are per app, per minute. Every response says where you are:</p>
          <Code>{`x-ratelimit-limit: 60\nx-ratelimit-remaining: 57\nx-ratelimit-reset: 1765170060   (unix seconds)`}</Code>
          <div className="flex flex-wrap gap-2">
            <Pill>Free {RATE_LIMITS.free}/min</Pill>
            <Pill tone="gold">Pro server {RATE_LIMITS.pro}/min</Pill>
            <Pill tone="gold">Max server {RATE_LIMITS.max}/min</Pill>
          </div>
          <p>To get the higher limit, link a Pro or Max server you manage in your app&apos;s settings. Over the limit you get <code>429</code> with <code>retry-after</code> in seconds.</p>
        </Section>
        <Section title="Errors" id="errors">
          <Code>{`HTTP/1.1 403\n{ "error": { "code": "scope", "message": "This key needs the rankings:read scope." } }`}</Code>
          <ul className="space-y-1">
            <li><code>400</code> a value is wrong (the message says which)</li>
            <li><code>401</code> no key, wrong key or revoked key</li>
            <li><code>403</code> missing scope, owner hasn&apos;t approved your app, or the app is suspended</li>
            <li><code>404</code> not found · <code>429</code> rate limited · <code>5xx</code> our fault, retry with backoff</li>
          </ul>
        </Section>
        <Section title="Sandbox" id="sandbox">
          <p>
            Keys that start with <code className="text-white">kb_test_</code> are sandbox keys. Rankings, servers and marketplace calls return fixed test data, and writes (such as
            announcements) are checked but never saved. Responses carry <code>koba-sandbox: 1</code>. Maps and the catalog are the same as live.
          </p>
        </Section>
        <Section title="Server owners stay in charge" id="owners">
          <p>
            Reading public data needs only a key. To change a server (<code>servers:write</code>) or receive its events (<code>events</code>), ask the owner from your app&apos;s page.
            They approve or deny it in their KOBA dashboard, and can revoke it at any time. Every change your app makes shows in their audit log.
          </p>
        </Section>
        <Section title="Fair use">
          <p>Don&apos;t resell raw data, scrape around the limits, or pretend to be KOBA. KOBA staff can suspend apps that break these rules; suspended keys get <code>403</code>.</p>
        </Section>
      </div>
    </DevShell>
  );
}
