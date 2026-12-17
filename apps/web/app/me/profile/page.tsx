import Link from "next/link";
import { challengeHistory, currentIdentityChallenge, ensureProfile, identitiesOf, verificationServers, xboxConfigured } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { ProfileEditor } from "@/components/profile/ProfileEditor";
import { LinkedAccounts } from "@/components/profile/LinkedAccounts";
import { profileExtras } from "@/components/profile/profile-page";
import { requireSession } from "@/lib/session";

export const metadata = { title: "My public page" };

/** A player's own public page: avatar, banner, about and social links. */
export default async function MyProfile({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; xbox?: string; xbox_error?: string; xbox_removed?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/me/profile");
  const [p, identities, servers, challenge, history] = await Promise.all([
    ensureProfile("player", s.userId, s.username),
    identitiesOf(s.userId),
    verificationServers(),
    currentIdentityChallenge(s.userId),
    challengeHistory(s.userId, 8),
  ]);
  return (
    <PublicShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold uppercase">My public page</h1>
        <Link href="/me/clan" className="btn-ghost min-h-11 px-4">
          My clan
        </Link>
      </div>
      <LinkedAccounts
        identities={identities}
        xboxSignIn={xboxConfigured()}
        servers={servers}
        challenge={challenge}
        history={history}
        xboxLinked={q.xbox === "linked"}
        xboxError={q.xbox_error}
        removed={!!q.xbox_removed}
      />
      <ProfileEditor extras={await profileExtras("player", s.userId)} p={p} kind="player" ownerKey={s.userId} saved={q.saved} error={q.error} fallbackAvatar={s.avatar?.replace("size=64", "size=256")} />
    </PublicShell>
  );
}
