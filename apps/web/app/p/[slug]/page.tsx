import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { ProfileView } from "@/components/profile/ProfileView";
import { loadProfile, profileMeta } from "@/components/profile/profile-page";

export const revalidate = 300;
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return profileMeta(await loadProfile("player", (await params).slug), "player");
}

/** A player's public page. */
export default async function PlayerPage({ params }: Props) {
  const p = await loadProfile("player", (await params).slug);
  if (!p) notFound();
  return (
    <PublicShell>
      <ProfileView p={p} />
    </PublicShell>
  );
}
