import { redirect } from "next/navigation";
import { ACCOUNT_TYPES, dashboardFor, ensureAccount } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { PublicShell } from "@/components/PublicShell";
import { safeNext } from "@/lib/safe-next";
import { requireSession, sessionDiscordId } from "@/lib/session";
import { chooseTypeAction } from "./actions";

export const metadata = { title: "Welcome to KOBA" };

/** First sign-in (Xbox, Discord or email, on the site or the KOBA app): pick Player or Business once. */
export default async function Welcome({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const q = await searchParams;
  const next = safeNext(q.next ?? null);
  const s = await requireSession(`/welcome${next ? `?${new URLSearchParams({ next })}` : ""}`);
  const discordId = sessionDiscordId(s);
  const account = await ensureAccount(s.userId, discordId ? { id: discordId, name: s.username, avatar: s.avatar } : undefined);
  if (account.accountType) redirect(next ?? dashboardFor(account.accountType));
  return (
    <PublicShell>
      <div className="mx-auto max-w-md space-y-4 py-4">
        <div className="text-center">
          <h1 className="font-display text-3xl font-bold uppercase">Welcome to KOBA</h1>
          <p className="mt-1 text-sm text-muted">One quick question so we open the right dashboard for you. You can change it later on your account page.</p>
        </div>
        {ACCOUNT_TYPES.map((t) => (
          <form key={t.id} action={chooseTypeAction}>
            <input type="hidden" name="type" value={t.id} />
            {next ? <input type="hidden" name="next" value={next} /> : null}
            <button className="card flex w-full items-center gap-4 text-left hover:border-white">
              <Icon name={t.id === "business" ? "servers" : "games"} size={32} />
              <span className="min-w-0 flex-1">
                <span className="font-display block text-xl font-bold uppercase">{t.label}</span>
                <span className="block text-sm text-muted">{t.hint}</span>
              </span>
              <Icon name="next" size={22} />
            </button>
          </form>
        ))}
      </div>
    </PublicShell>
  );
}
