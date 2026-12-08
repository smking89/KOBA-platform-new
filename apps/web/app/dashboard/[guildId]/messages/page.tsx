import Link from "next/link";
import { MESSAGE_EVENTS, MESSAGE_FEATURES, listMessages } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { PageHeader } from "@/components/Form";
import { Icon, type IconName } from "@/components/Icon";

export const metadata = { title: "Messages" };

export default async function Messages({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  await requireGuild(guildId);
  const all = await listMessages(guildId);
  return (
    <>
      <PageHeader title="Messages" subtitle="Every message KOBAbot sends, by feature. Each one has an in-game line and a Discord embed, switched on and off separately." />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {MESSAGE_FEATURES.map((f) => {
          const events = MESSAGE_EVENTS.filter((e) => e.feature === f.id);
          const on = events.filter((e) => {
            const m = all.get(e.key);
            return m && e.live && (m.ingameEnabled || m.discordEnabled);
          }).length;
          const live = events.some((e) => e.live);
          return (
            <li key={f.id}>
              <Link href={`/dashboard/${guildId}/messages/${f.id}`} className="card row-item flex min-h-20 items-center gap-3">
                <Icon name={f.icon as IconName} size={26} />
                <span className="flex-1">
                  <span className="block font-display text-base font-bold">{f.label}</span>
                  <span className="block text-xs text-muted">
                    {events.length} message{events.length === 1 ? "" : "s"} · {live ? `${on} on` : "Soon"}
                  </span>
                </span>
                <Icon name="next" size={18} className="text-muted" />
              </Link>
            </li>
          );
        })}
        <li>
          <Link href={`/dashboard/${guildId}/broadcasts`} className="card row-item flex min-h-20 items-center gap-3">
            <Icon name="broadcast" size={26} />
            <span className="flex-1">
              <span className="block font-display text-base font-bold">Broadcasts</span>
              <span className="block text-xs text-muted">Send now and timed announcements</span>
            </span>
            <Icon name="next" size={18} className="text-muted" />
          </Link>
        </li>
      </ul>
    </>
  );
}
