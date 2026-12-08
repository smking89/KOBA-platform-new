import { Code, DevShell, Section } from "@/components/dev/DevShell";
import { Icon } from "@/components/Icon";

export const metadata = { title: "SDKs" };

const DL = ({ href, name }: { href: string; name: string }) => (
  <a href={href} download className="btn-ghost min-h-10 px-3 text-sm">
    <Icon name="download" size={18} /> {name}
  </a>
);

export default function Sdks() {
  const site = process.env.WEB_URL ?? "";
  return (
    <DevShell active="/sdks" title="SDKs" intro="Single-file clients with no dependencies. Drop the file into your project; it retries rate limits and server errors for you.">
      <div className="space-y-4">
        <Section title="JavaScript and TypeScript">
          <div className="flex flex-wrap gap-2">
            <DL href={`${site}/sdk/koba.js`} name="koba.js" />
            <DL href={`${site}/sdk/koba.d.ts`} name="koba.d.ts (types)" />
          </div>
          <Code>{`import { Koba, KobaError, verifyWebhook } from "./koba.js";

const koba = new Koba(process.env.KOBA_KEY);

const { players } = await koba.rankings({ limit: 10 });
const png = await koba.mapImage({ seed: 1203214132, size: 4000 });
const { listings } = await koba.listings({ hashtag: "pvp", sort: "top" });

try {
  await koba.announce("123456789012345678", { message: "Wipe tonight at 7 PM!", everyMinutes: 60 });
} catch (e) {
  if (e instanceof KobaError && e.code === "not_approved") console.log("Ask the owner to approve the app");
}`}</Code>
          <p>Works in Node 18+, Deno, Bun and Cloudflare Workers. In a browser, use it only with a Login with KOBA token, never with an API key.</p>
        </Section>
        <Section title="Python">
          <div className="flex flex-wrap gap-2">
            <DL href={`${site}/sdk/koba.py`} name="koba.py" />
          </div>
          <Code>{`import os
from koba import Koba, KobaError, verify_webhook

koba = Koba(os.environ["KOBA_KEY"])

for p in koba.rankings(limit=10)["players"]:
    print(p["rank"], p["gamertag"], p["score"], p["tier"])

open("map.png", "wb").write(koba.map_image(1203214132, size=4000))`}</Code>
          <p>Python 3.8+, standard library only. Great for discord.py bots.</p>
        </Section>
        <Section title="Something else?">
          <p>The API is plain HTTPS and JSON, so any language works. The reference page has a curl example for every endpoint.</p>
        </Section>
      </div>
    </DevShell>
  );
}
