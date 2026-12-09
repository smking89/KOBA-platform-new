import { OAUTH_SCOPES } from "@kobabot/core/developer-catalog";
import { Code, DevShell, Section } from "@/components/dev/DevShell";
import { apiBase, devUrl } from "@/lib/dev-url";

export const metadata = { title: "Login with KOBA" };

export default function OAuthDocs() {
  const base = apiBase();
  const authorize = devUrl("/oauth/authorize").startsWith("/") ? `${process.env.WEB_URL ?? ""}${devUrl("/oauth/authorize")}` : devUrl("/oauth/authorize");
  const token = process.env.DEVELOPER_URL ? `${base}/oauth/token` : `${base}/oauth/token`;
  return (
    <DevShell active="/oauth" title="Login with KOBA" intro="Let players sign in to your site with their KOBA account. OAuth 2 with PKCE; no passwords touch your site.">
      <div className="space-y-4">
        <Section title="1. Set up your app">
          <p>On your app&apos;s page, add your exact redirect URLs. If your app has a server, make a client secret too (single-page and mobile apps use PKCE alone).</p>
        </Section>
        <Section title="2. Send the player to KOBA">
          <Code>{`${authorize}
  ?client_id=<your app id>
  &redirect_uri=https://your.site/callback
  &response_type=code
  &scope=identify rank
  &state=<random, check it on return>
  &code_challenge=<base64url(sha256(verifier))>
  &code_challenge_method=S256`}</Code>
          <ul className="space-y-1">
            {OAUTH_SCOPES.map((s) => (
              <li key={s.id}>
                <code className="text-koba-gold">{s.id}</code> {s.hint}
              </li>
            ))}
          </ul>
          <p>The player sees your app&apos;s name and what it asks for, then KOBA sends them back with <code>?code=…&amp;state=…</code>. Codes work once, for 5 minutes.</p>
        </Section>
        <Section title="3. Swap the code for a token">
          <Code>{`curl -X POST ${token} \\
  -d grant_type=authorization_code \\
  -d code=kbc_… \\
  -d client_id=<your app id> \\
  -d redirect_uri=https://your.site/callback \\
  -d code_verifier=<verifier> \\
  -d client_secret=kbs_…   # only if your app has one

{ "access_token": "kbo_…", "token_type": "Bearer", "expires_in": 3600, "scope": "identify rank" }`}</Code>
        </Section>
        <Section title="4. Who is it?">
          <Code>{`curl ${base}/v1/me -H "Authorization: Bearer kbo_…"

{ "id": "123…", "username": "Kova", "avatar": "https://cdn.discordapp.com/…",
  "gamertag": "Kova_US", "gamertag_verified": true, "rank": { "score": 1218, "tier": "Gold II", "level": 14 } }`}</Code>
          <p>Tokens last an hour. Sign the player in again when it runs out.</p>
        </Section>
      </div>
    </DevShell>
  );
}
