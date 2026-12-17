import type { AccountView } from "@kobabot/core";
import { removeEmailAction, renameAccountAction, setAccountTypeAction, unlinkDiscordAction } from "@/lib/login-actions";
import { EmailCodeForm } from "../EmailCodeForm";
import { Icon } from "../Icon";

/**
 * "Your KOBA account": the ways this account signs in. Discord is optional; Xbox and email work on their own, and
 * every one of them lands on the same account (site, KOBA app, Rivals, Discord servers stay in sync).
 */
export function SignInMethods({ account, xbox, emailOn, notice, error }: { account: AccountView; xbox: string | null; emailOn: boolean; notice?: string; error?: string }) {
  const madeWithDiscord = account.discordId === account.id;
  return (
    <section id="sign-in" className="card mb-4 space-y-4">
      <div className="flex items-center gap-3">
        <Icon name="safe" size={22} />
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold tracking-[0.08em] uppercase">Your KOBA account</h2>
          <p className="text-sm text-muted">Sign in any of these ways and you land on this same account, on the site, the KOBA app and Rivals.</p>
        </div>
      </div>

      <form action={renameAccountAction} className="flex gap-2">
        <input name="name" defaultValue={account.name} maxLength={32} aria-label="Account name" className="field min-w-0 flex-1" />
        <button className="btn-ghost min-h-11 px-4">Save name</button>
      </form>

      <form action={setAccountTypeAction} className="flex gap-2" aria-label="Account type">
        {(["player", "business"] as const).map((t) => (
          <button
            key={t}
            name="type"
            value={t}
            aria-pressed={account.accountType === t}
            className={`min-h-11 flex-1 rounded-xl px-4 text-sm ${account.accountType === t ? "border-2 border-white bg-koba-black font-bold text-white" : "border border-white/15 text-muted"}`}
          >
            {t === "business" ? "Business" : "Player"}
          </button>
        ))}
      </form>

      <ul className="space-y-2">
        <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-3">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-[0.08em] text-muted uppercase">Discord</p>
            <p className="text-sm">{account.discordId ? "Linked" : <span className="text-muted">Not linked. Optional: needed to manage a Discord server on KOBA.</span>}</p>
          </div>
          {!account.discordId ? (
            <a href="/api/auth/login?provider=discord&link=1" className="btn-ghost min-h-11 px-4">
              Link Discord
            </a>
          ) : !madeWithDiscord ? (
            <form action={unlinkDiscordAction}>
              <button className="btn-ghost min-h-11 px-4">Unlink</button>
            </form>
          ) : null}
        </li>
        <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-3">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-[0.08em] text-muted uppercase">Xbox</p>
            <p className="text-sm">{xbox ? <b className="text-white">{xbox}</b> : <span className="text-muted">Not linked. Link it under Linked accounts below.</span>}</p>
          </div>
        </li>
        <li className="space-y-3 rounded-xl border border-white/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-[0.08em] text-muted uppercase">Email</p>
              <p className="truncate text-sm">{account.email ? <b className="text-white">{account.email}</b> : <span className="text-muted">Not added. Sign in with a code sent to your email.</span>}</p>
            </div>
            {account.email ? (
              <form action={removeEmailAction}>
                <button className="btn-ghost min-h-11 px-4">Remove</button>
              </form>
            ) : null}
          </div>
          {!account.email && emailOn ? <EmailCodeForm mode="add" /> : null}
        </li>
      </ul>

      {notice ? (
        <p className="flex items-center gap-2 text-sm">
          <Icon name="check" size={18} /> {notice}
        </p>
      ) : null}
      {error ? (
        <p className="flex items-center gap-2 text-sm" role="alert">
          <Icon name="warning" size={18} /> {error}
        </p>
      ) : null}
    </section>
  );
}
