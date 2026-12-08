import Link from "next/link";
import { notFound } from "next/navigation";
import { MESSAGE_EVENTS, MESSAGE_FEATURES, listMessages } from "@kobabot/core";
import { getTextChannels } from "@/lib/discord";
import { requireGuild } from "@/lib/session";
import { PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { MessageEditor } from "@/components/MessageEditor";
import { resetMessageAction, saveMessageAction } from "../../setup-actions";

export default async function FeatureMessages({ params, searchParams }: { params: Promise<{ guildId: string; feature: string }>; searchParams: Promise<{ saved?: string; error?: string; key?: string }> }) {
  const { guildId, feature } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const f = MESSAGE_FEATURES.find((x) => x.id === feature);
  if (!f) notFound();
  const [all, channels] = await Promise.all([listMessages(guildId), getTextChannels(guildId)]);
  const events = MESSAGE_EVENTS.filter((e) => e.feature === f.id);
  return (
    <>
      <Link href={`/dashboard/${guildId}/messages`} className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-soft">
        <Icon name="back" size={16} /> All messages
      </Link>
      <PageHeader title={f.label} subtitle={`${f.label} messages. In game: colours and gradients, no emojis. Discord: a full embed.`} />
      {f.id === "killfeed" ? (
        <p className="card mb-3 text-sm">
          The killfeed has its own editor with random variants and conditions.{" "}
          <Link href={`/dashboard/${guildId}/killfeed`} className="font-semibold text-koba-red underline">
            Open the killfeed
          </Link>
        </p>
      ) : null}
      <div className="space-y-4">
        {events.map((e) => {
          const m = all.get(e.key)!;
          const here = q.key === e.key;
          return (
            <details key={e.key} id={e.key} open={here || events.length === 1} className="card group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3">
                <span className="flex-1">
                  <span className="block font-display text-base font-bold">{e.label}</span>
                  <span className="block text-xs text-muted">{e.hint}</span>
                </span>
                {!e.live ? <span className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">Soon</span> : null}
                <span className="flex gap-1.5" aria-label={`In game ${m.ingameEnabled ? "on" : "off"}, Discord ${m.discordEnabled ? "on" : "off"}`}>
                  <Icon name="chat" size={18} active={m.ingameEnabled} />
                  <Icon name="announce" size={18} active={m.discordEnabled} />
                </span>
                <Icon name="expand" size={18} className="text-muted transition group-open:rotate-180" />
              </summary>
              {here && q.saved ? (
                <p className="mt-3 flex items-center gap-2 text-sm">
                  <Icon name="check" size={18} className="text-koba-green" /> {q.saved === "reset" ? "Back to the KOBA default." : "Saved."}
                </p>
              ) : null}
              {here && q.error ? (
                <p className="mt-3 flex items-center gap-2 text-sm">
                  <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
                </p>
              ) : null}
              <form action={saveMessageAction.bind(null, guildId, e.key)} className="mt-4 space-y-3">
                <MessageEditor
                  event={e}
                  initial={{ ingameEnabled: m.ingameEnabled, ingameTemplate: m.ingameTemplate, discordEnabled: m.discordEnabled, channelId: m.channelId, embed: m.embed }}
                  channels={channels.map((c) => ({ id: c.id, name: c.name }))}
                />
                <div className="flex flex-wrap gap-2">
                  <button className="btn-primary">Save</button>
                  {m.custom ? (
                    <button formAction={resetMessageAction.bind(null, guildId, e.key)} className="btn-ghost">
                      <Icon name="reset" size={18} /> Use KOBA default
                    </button>
                  ) : null}
                </div>
              </form>
            </details>
          );
        })}
      </div>
    </>
  );
}
