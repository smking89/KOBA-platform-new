import "server-only";
import { redirect } from "next/navigation";
import { type AccountView, dashboardFor, ensureAccount } from "@kobabot/core";
import { type Session, sessionDiscordId } from "./session";

/**
 * Where a player goes right after signing in (koba, 2026-12-17): first time, pick Player or Business on /welcome;
 * after that, straight to their own dashboard (or the page they were on their way to).
 */
export function afterSignInUrl(account: Pick<AccountView, "accountType">, next: string | null) {
  if (!account.accountType) return `/welcome${next ? `?${new URLSearchParams({ next })}` : ""}`;
  return next && next !== "/" ? next : dashboardFor(account.accountType);
}

/** The signed-in account, sent to /welcome first if it hasn't picked a type yet. */
export async function requireAccountType(s: Session, here: string) {
  const discordId = sessionDiscordId(s);
  const account = await ensureAccount(s.userId, discordId ? { id: discordId, name: s.username, avatar: s.avatar } : undefined);
  if (!account.accountType) redirect(`/welcome?${new URLSearchParams({ next: here })}`);
  return account;
}
