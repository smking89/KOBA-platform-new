import { notFound } from "next/navigation";
import { PublicShell } from "@/components/PublicShell";
import { ProfileView } from "@/components/profile/ProfileView";
import { loadProfile, profileExtras, profileMeta } from "@/components/profile/profile-page";

export const revalidate = 60;
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return profileMeta(await loadProfile("server", (await params).slug), "server");
}

/** A server's public page: link buttons, then a live-map button for each game server. */
export default async function ServerPage({ params }: Props) {
  const p = await loadProfile("server", (await params).slug);
  if (!p) notFound();
  const x = await profileExtras("server", p.ownerKey!);
  return (
    <PublicShell>
      <ProfileView p={p} {...x} />
    </PublicShell>
  );
}
