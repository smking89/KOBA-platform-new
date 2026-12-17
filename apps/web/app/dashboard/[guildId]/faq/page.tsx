import { prisma, type FaqEntry } from "@kobabot/core";
import { getTextChannels, type DiscordChannel } from "@/lib/discord";
import { requireGuild } from "@/lib/session";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { deleteFaqAction, saveFaqAction } from "../channel-tools-actions";

export const metadata = { title: "FAQ auto-replies" };

export default async function Faq({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [entries, channels] = await Promise.all([prisma.faqEntry.findMany({ where: { guildId }, orderBy: { createdAt: "asc" } }), getTextChannels(guildId)]);
  return (
    <>
      <PageHeader title="FAQ auto-replies" subtitle="When someone writes a keyword in chat, KOBAbot answers. Good for wipe times, rules, how to link and server info." />
      {q.error ? <p className="card mb-3 border-koba-red text-sm">{q.error}</p> : null}
      {q.saved ? <p className="card mb-3 text-sm">{q.saved === "deleted" ? "Deleted." : "Saved. KOBAbot picks it up within a minute."}</p> : null}
      <p className="mb-3 text-sm text-soft">
        KOBAbot answers at most once every 15 seconds in a channel. This needs Message Content Intent turned on for the bot in the Discord Developer Portal (Bot, Privileged Gateway Intents).
      </p>
      <div className="space-y-3">
        {entries.map((e) => (
          <details key={e.id} className="card">
            <summary className="flex min-h-11 cursor-pointer list-none flex-col justify-center">
              <span className="font-semibold">{e.keywords.join(", ")}</span>
              <span className="text-xs text-muted">
                Used {e.uses} times{e.enabled ? "" : " · off"}
              </span>
            </summary>
            <FaqForm guildId={guildId} entry={e} channels={channels} />
            <form action={deleteFaqAction.bind(null, guildId, e.id)} className="mt-3">
              <button className="btn-ghost w-full text-sm">Delete</button>
            </form>
          </details>
        ))}
        <details className="card" open={entries.length === 0}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center font-semibold">New answer</summary>
          <FaqForm guildId={guildId} channels={channels} />
        </details>
      </div>
    </>
  );
}

function FaqForm({ guildId, entry, channels }: { guildId: string; entry?: FaqEntry; channels: DiscordChannel[] }) {
  return (
    <form action={saveFaqAction.bind(null, guildId, entry?.id ?? null)} className="mt-4 space-y-3">
      <Field label="Keywords" hint="Split with commas. Any one of them triggers the answer, as whole words.">
        <input name="keywords" required defaultValue={entry?.keywords.join(", ")} placeholder="wipe, when is wipe, next wipe" className="field" />
      </Field>
      <Field label="Answer">
        <textarea name="answer" required rows={3} maxLength={1500} defaultValue={entry?.answer} placeholder="We wipe every Thursday at 18:00 UK time." className="field" />
      </Field>
      <p className="text-sm font-semibold">Only in these channels</p>
      <div className="flex flex-wrap gap-2">
        {channels.map((c) => (
          <label key={c.id} className="cursor-pointer">
            <input type="checkbox" name="channelIds" value={c.id} defaultChecked={entry?.channelIds.includes(c.id)} className="peer sr-only" />
            <span className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:font-bold peer-checked:text-white peer-checked:ring-1 peer-checked:ring-white">#{c.name}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">None picked = every channel.</p>
      <Toggle name="enabled" label="On" defaultChecked={entry?.enabled ?? true} />
      <button className="btn-primary w-full sm:w-auto">{entry ? "Save" : "Add answer"}</button>
    </form>
  );
}
