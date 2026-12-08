import { ensureProfile } from "@kobabot/core";
import { PageHeader } from "@/components/Form";
import { ProfileEditor } from "@/components/profile/ProfileEditor";
import { profileExtras } from "@/components/profile/profile-page";
import { requireGuild } from "@/lib/session";

export const metadata = { title: "Public page" };

/** The server's public page: what players see before they join. */
export default async function ServerPublicPage({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  const { guild } = await requireGuild(guildId);
  const p = await ensureProfile("server", guild.id, guild.name);
  return (
    <>
      <PageHeader title="Public page" subtitle="Your server's page on KOBA: avatar, banner, about, social links and your servers' live maps." />
      <ProfileEditor extras={await profileExtras("server", guild.id)} p={p} kind="server" ownerKey={guild.id} saved={q.saved} error={q.error} />
    </>
  );
}
