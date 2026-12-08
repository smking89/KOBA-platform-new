import { Footer } from "@/components/Footer";
import { GuildNav } from "@/components/GuildNav";
import { requireGuild } from "@/lib/session";

export default async function GuildLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ guildId: string }>;
}) {
  const { guildId } = await params;
  const { guild } = await requireGuild(guildId);
  return (
    <div className="flex">
      <GuildNav guildId={guild.id} guildName={guild.name} />
      <main className="min-w-0 flex-1 px-4 pt-5 pb-28 md:px-8 md:pb-10">
        <div className="mx-auto max-w-4xl">
          {children}
          <Footer />
        </div>
      </main>
    </div>
  );
}
