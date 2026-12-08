import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { ProfileView } from "@/components/profile/ProfileView";
import { loadProfile, profileExtras, profileMeta } from "@/components/profile/profile-page";

export const revalidate = 60;
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return profileMeta(await loadProfile("clan", (await params).slug), "clan");
}

/** A clan's public page, laid out like the Rivals profile. */
export default async function ClanPage({ params }: Props) {
  const p = await loadProfile("clan", (await params).slug);
  if (!p) notFound();
  const x = await profileExtras("clan", p.ownerKey!);
  return (
    <PublicShell>
      <ProfileView p={p} {...x} />
    </PublicShell>
  );
}
