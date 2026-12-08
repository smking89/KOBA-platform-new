import { redirect } from "next/navigation";
import { can, clanOfPlayer, ensureProfile } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { ProfileEditor } from "@/components/profile/ProfileEditor";
import { profileExtras } from "@/components/profile/profile-page";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Clan page" };

/** The clan's public page, edited by the leader or a rank with "Edit the clan and its page". */
export default async function ClanPageEditor({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/me/clan/page");
  const c = await clanOfPlayer(s.userId);
  if (!c || !can(c, s.userId, "edit")) redirect("/me/clan");
  const p = await ensureProfile("clan", c.id, `[${c.tag}] ${c.name}`);
  return (
    <PublicShell>
      <h1 className="mb-4 font-display text-2xl font-bold uppercase">Clan page</h1>
      <ProfileEditor extras={await profileExtras("clan", c.id, s.userId)} p={p} kind="clan" ownerKey={c.id} saved={q.saved} error={q.error} />
    </PublicShell>
  );
}
