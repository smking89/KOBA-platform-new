import { redirect } from "next/navigation";
import { UserError, checkAuthorize } from "@kobabot/core";
import { OAUTH_SCOPES } from "@kobabot/core/developer-catalog";
import { Icon } from "@/components/Icon";
import { DevShell } from "@/components/dev/DevShell";
import { devLogin } from "@/lib/dev-url";
import { getSession } from "@/lib/session";
import { answerAuthorize } from "./actions";

export const metadata = { title: "Sign in with KOBA" };

export default async function Authorize({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const q = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const session = await getSession();
  if (!session) redirect(devLogin(`/oauth/authorize?${q.toString().replace(/\+/g, "%20")}`));
  let check: Awaited<ReturnType<typeof checkAuthorize>>;
  try {
    check = await checkAuthorize(q);
  } catch (e) {
    return (
      <DevShell active="/oauth" title="Sign in with KOBA">
        <p className="card text-sm" role="alert">
          {e instanceof UserError ? e.message : "This sign-in link is broken."} Tell the site that sent you here.
        </p>
      </DevShell>
    );
  }
  const { app, scopes } = check;
  return (
    <DevShell active="/oauth" title="Sign in with KOBA">
      <form action={answerAuthorize} className="card mx-auto max-w-md space-y-4 text-center">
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
          Signed in as <b className="text-white">{session.username}</b>. {app.name} never sees your Discord login or your servers. You&apos;ll go back to{" "}
          <b className="text-white">{/^https?:/.test(check.redirectUri) ? new URL(check.redirectUri).host : `the ${app.name} app`}</b>.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button name="answer" value="deny" className="btn-ghost">Cancel</button>
          <button name="answer" value="allow" className="btn-primary">Allow</button>
        </div>
      </form>
    </DevShell>
  );
}
