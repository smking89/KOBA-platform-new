import { redirect } from "next/navigation";
import { accountOf, emailConfigured, xboxConfigured, xboxErrorText } from "@kobabot/core";
import { EmailCodeForm } from "@/components/EmailCodeForm";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { afterSignInUrl } from "@/lib/after-sign-in";
import { safeNext } from "@/lib/safe-next";
import { getSession } from "@/lib/session";

export const metadata = { title: "Sign in" };

/**
 * One KOBA account for the site, dashboards, the KOBA app and Rivals. Discord is one way in, not the only one: Xbox
 * (Microsoft) and an email code work too, and all of them can be added to the same account later.
 */
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const q = await searchParams;
  const next = safeNext(q.next ?? null);
  const s = await getSession();
  if (s) redirect(afterSignInUrl((await accountOf(s.userId)) ?? { accountType: null }, next));
  const qs = next ? `&${new URLSearchParams({ next })}` : "";
  const error = q.error === "xbox_off" ? "Xbox sign-in isn't switched on yet." : q.error ? xboxErrorText(q.error) : null;
  return (
    <PublicShell>
      <div className="mx-auto max-w-md space-y-4 py-4">
        <div className="text-center">
          <h1 className="font-display text-3xl font-bold uppercase">Sign in to KOBA</h1>
          <p className="mt-1 text-sm text-muted">One account for the KOBA site, the KOBA app, Rivals and every KOBA Discord server. Pick any way in; you can add the others later.</p>
        </div>
        {error ? (
          <p className="card flex items-center gap-2 text-sm" role="alert">
            <Icon name="warning" size={18} /> {error}
          </p>
        ) : null}
        <section className="card space-y-3">
          {xboxConfigured() ? (
            <a href={`/api/xbox/login?${next ? new URLSearchParams({ next }) : ""}`} className="btn-primary min-h-12 w-full px-4">
              Sign in with Xbox
            </a>
          ) : null}
          <a href={`/api/auth/login?provider=discord${qs}`} className="btn-ghost min-h-12 w-full px-4">
            Continue with Discord
          </a>
          <p className="text-center text-xs text-muted">Running a Discord server? Use Discord, so KOBA can see the servers you manage.</p>
        </section>
        {emailConfigured() ? (
          <section className="card space-y-3">
            <h2 className="font-display text-sm font-bold tracking-[0.08em] uppercase">Or use your email</h2>
            <EmailCodeForm next={next ?? undefined} />
          </section>
        ) : null}
      </div>
    </PublicShell>
  );
}
