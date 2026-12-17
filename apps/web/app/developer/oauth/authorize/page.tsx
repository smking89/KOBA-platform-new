import Image from "next/image";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { KOBA_APP_ID, UserError, checkAuthorize, ensureAccount, issueCode } from "@kobabot/core";
import { OAUTH_SCOPES } from "@kobabot/core/developer-catalog";
import { BRAND_ICON } from "@/components/brand";
import { Icon } from "@/components/Icon";
import { devLogin } from "@/lib/dev-url";
import { getSession } from "@/lib/session";
import { answerAuthorize } from "./actions";

export const metadata = { title: "Sign in with KOBA" };

/**
 * A plain sign-in screen, not the developer portal: players get here from the KOBA app or another app's
 * "Login with KOBA" button, so the portal's menu and "KOBA Developers" header would only confuse them.
 */
function SignInScreen({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Image src={BRAND_ICON} alt="KOBA" width={56} height={56} className="mb-4" />
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}

export default async function Authorize({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const q = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const session = await getSession();
  if (!session) redirect(devLogin(`/oauth/authorize?${q.toString().replace(/\+/g, "%20")}`));
  // First sign-in (also from the KOBA app): pick Player or Business before going back to the app.
  const welcomeUrl = `${process.env.WEB_URL ?? ""}/welcome?${new URLSearchParams({ next: `/developer/oauth/authorize?${q.toString().replace(/\+/g, "%20")}` })}`;
  const account = await ensureAccount(session.userId, { id: session.userId, name: session.username, avatar: session.avatar }).catch(() => null);
  if (account && !account.accountType) redirect(welcomeUrl);
  let check: Awaited<ReturnType<typeof checkAuthorize>>;
  try {
    check = await checkAuthorize(q);
  } catch (e) {
    return (
      <SignInScreen>
        <p className="card text-center text-sm" role="alert">
          {e instanceof UserError ? e.message : "This sign-in link is broken."} Go back to the app and try again.
        </p>
      </SignInScreen>
    );
  }
  const { app, scopes } = check;

  // KOBA's own phone app needs no "Allow" step: signing in with Discord is the answer. Straight back to the app.
  // Not a server redirect: phone browsers can refuse to open an app (koba://, exp://) from a redirect nobody
  // tapped, which left players on a blank page. The page tries by itself and also shows a button to tap.
  if (app.id === KOBA_APP_ID) {
    const code = await issueCode({ appId: app.id, user: { id: session.userId, username: session.username, avatar: session.avatar }, scopes, redirectUri: check.redirectUri, challenge: check.challenge });
    const back = new URL(check.redirectUri);
    back.searchParams.set("code", code);
    if (check.state) back.searchParams.set("state", check.state);
    const href = back.toString();
    return (
      <SignInScreen>
        <div className="card space-y-4 text-center">
          <p className="font-display text-2xl font-bold">You&apos;re signed in</p>
          <p className="text-sm text-soft">
            Signed in as <b className="text-white">{session.username}</b>. Tap below to go back to the KOBA app.
          </p>
          <a href={href} className="btn-primary block w-full">Back to the KOBA app</a>
        </div>
        <script dangerouslySetInnerHTML={{ __html: `location.replace(${JSON.stringify(href).replace(/</g, "\\u003c")})` }} />
      </SignInScreen>
    );
  }

  return (
    <SignInScreen>
      <form action={answerAuthorize} className="card space-y-4 text-center">
        <input type="hidden" name="q" value={q.toString()} />
        <p className="font-display text-2xl font-bold">{app.name}</p>
        <p className="text-sm text-soft">wants to know who you are on KOBA.</p>
        {app.website ? <p className="text-xs text-muted">{new URL(app.website).host}</p> : null}
        <ul className="space-y-2 text-left text-sm">
          {scopes.map((s) => (
            <li key={s} className="flex items-center gap-2">
              <Icon name="check" size={18} className="text-[#3ddc84]" />
              {OAUTH_SCOPES.find((o) => o.id === s)?.hint}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">
          Signed in as <b className="text-white">{session.username}</b>. {app.name} never sees how you sign in or your Discord servers. You&apos;ll go back to{" "}
          <b className="text-white">{/^https?:/.test(check.redirectUri) ? new URL(check.redirectUri).host : `the ${app.name} app`}</b>.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button name="answer" value="deny" className="btn-ghost">Cancel</button>
          <button name="answer" value="allow" className="btn-primary">Allow</button>
        </div>
      </form>
    </SignInScreen>
  );
}
