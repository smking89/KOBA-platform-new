import { WEBHOOK_BACKOFF_SECONDS } from "@kobabot/core";
import { WEBHOOK_EVENTS } from "@kobabot/core/developer-catalog";
import { Code, DevShell, Pill, Section } from "@/components/dev/DevShell";

export const metadata = { title: "Webhooks" };

const wait = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${s / 60} min` : `${s / 3600} h`);

export default function Webhooks() {
  return (
    <DevShell active="/webhooks" title="Webhooks" intro="KOBA sends events to your HTTPS endpoint as they happen. Add webhooks on your app's page.">
      <div className="space-y-4">
        <Section title="Events">
          <ul className="divide-y divide-line">
            {WEBHOOK_EVENTS.map((e) => (
              <li key={e.id} className="grid gap-1 py-2 sm:grid-cols-[150px_minmax(0,1fr)]">
                <span className="flex items-center gap-2">
                  <code className="text-white">{e.id}</code>
                  {e.live ? null : <Pill>soon</Pill>}
                </span>
                <span>{e.label}</span>
              </li>
            ))}
          </ul>
          <p>Server events reach your app only after that server&apos;s owner approves it for <code>events</code>. Marketplace orders go to the seller&apos;s own apps.</p>
          <p>
            Wipes are public: add the Discord server ids to follow on the webhook and <code>server.wipe</code> arrives with no approval needed. Paste a Discord channel webhook link
            (<code>discord.com/api/webhooks/…</code>) as the URL and KOBA sends a finished Discord message instead of JSON. The official Wipe Alerts app does both in one step.
          </p>
        </Section>
        <Section title="What we send">
          <Code>{`POST https://your.site/koba-hook\nContent-Type: application/json\nKOBA-Event: kill\nKOBA-Delivery: cmh2…\nKOBA-Signature: t=1765170000,v1=5f2c…\n\n${JSON.stringify({ id: "evt_8kQ…", type: "kill", guildId: "123456789012345678", createdAt: "2026-12-08T05:00:00.000Z", data: WEBHOOK_EVENTS[0]!.sample }, null, 2)}`}</Code>
          <p>Answer with any 2xx within 10 seconds. Do slow work after you answer.</p>
        </Section>
        <Section title="Check the signature">
          <p>
            Each webhook has its own signing secret (<code>whsec_…</code>, shown once). The signature is an HMAC-SHA256 of <code>{"<t>.<raw body>"}</code>. Reject it if it doesn&apos;t
            match or <code>t</code> is more than 5 minutes old.
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-2">
            <Code label="Node.js">{`import { createHmac, timingSafeEqual } from "node:crypto";

export function verify(secret, rawBody, header) {
  const t = Number(/t=(\\d+)/.exec(header)?.[1]);
  const v1 = /v1=([0-9a-f]{64})/.exec(header)?.[1];
  if (!t || !v1 || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const want = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");
  return timingSafeEqual(Buffer.from(want), Buffer.from(v1));
}`}</Code>
            <Code label="Python">{`import hmac, hashlib, re, time

def verify(secret: str, raw_body: bytes, header: str) -> bool:
    t = re.search(r"t=(\\d+)", header); v1 = re.search(r"v1=([0-9a-f]{64})", header)
    if not t or not v1 or abs(time.time() - int(t[1])) > 300:
        return False
    msg = t[1].encode() + b"." + raw_body
    want = hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, v1[1])`}</Code>
          </div>
        </Section>
        <Section title="Retries and the log">
          <p>
            If your endpoint fails or times out we try again after {WEBHOOK_BACKOFF_SECONDS.map(wait).join(", ")}, then give up. The same <code>KOBA-Delivery</code> id is sent each time, so
            you can skip repeats. Your app&apos;s page shows the last deliveries with their status code. Logs are kept 30 days.
          </p>
          <p>Webhook URLs must be public <code>https://</code> addresses. Private and internal addresses are refused.</p>
        </Section>
      </div>
    </DevShell>
  );
}
