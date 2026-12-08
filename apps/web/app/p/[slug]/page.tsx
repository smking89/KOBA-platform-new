import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { ProfileView } from "@/components/profile/ProfileView";
import { loadProfile, profileExtras, profileMeta } from "@/components/profile/profile-page";

export const revalidate = 60;
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return profileMeta(await loadProfile("player", (await params).slug), "player");
}

/** A player's public page: Linktree header, then cards built from real data. */
export default async function PlayerPage({ params }: Props) {
  const p = await loadProfile("player", (await params).slug);
  if (!p) notFound();
  const x = await profileExtras("player", p.ownerKey!);
  return (
    <PublicShell>
      <ProfileView p={p} {...x} />
    </PublicShell>
  );
}
