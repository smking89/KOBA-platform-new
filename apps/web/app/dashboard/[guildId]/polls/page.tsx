import { pollTally, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getTextChannels } from "@/lib/discord";
import { Empty, Field, PageHeader } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { createPollAction, endPollAction } from "../community-actions";

export const metadata = { title: "Polls" };

export default async function Polls({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [polls, channels] = await Promise.all([prisma.poll.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: 30 }), getTextChannels(guildId)]);
  const tallies = await Promise.all(polls.map((p) => pollTally(p.id, p.choices.length)));
  return (
    <>
      <PageHeader title="Polls" subtitle="A question with a button per choice. One vote each, and members can change it until the poll ends. Staff can also use /server poll." />
      <Notice saved={q.saved} error={q.error} map={{ "1": "Done. KOBAbot posts or updates it in Discord within 15 seconds." }} />
      <form action={createPollAction.bind(null, guildId)} className="card space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">New poll</h2>
        <Field label="Question">
          <input name="question" required maxLength={200} className="field" />
        </Field>
        <Field label="Choices" hint="One per line, 2 to 10.">
          <textarea name="choices" rows={4} required className="field" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Channel">
            <Select name="channelId" defaultValue={channels[0]?.id ?? ""} className="field">
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="How long" hint="Like 2h or 3d. Empty = until you end it.">
            <input name="duration" maxLength={20} className="field w-40" />
          </Field>
        </div>
        <button className="btn-primary w-full sm:w-auto">Post poll</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Polls</h2>
        {polls.length === 0 ? <Empty>No polls yet.</Empty> : null}
        <ul className="space-y-3">
          {polls.map((p, n) => {
            const counts = tallies[n]!;
            const total = counts.reduce((a, b) => a + b, 0);
            return (
              <li key={p.id} className="space-y-1 rounded-2xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="min-w-0 flex-1 font-bold">{p.question}</span>
                  <span className="text-xs text-muted">{p.status === "open" ? "open" : "ended"} · {total} votes</span>
                  {p.status === "open" ? (
                    <form action={endPollAction.bind(null, guildId, p.id)}>
                      <button className="btn-ghost">End</button>
                    </form>
                  ) : null}
                </div>
                <ul className="text-sm text-soft">
                  {p.choices.map((c, k) => (
                    <li key={k}>
                      {c}: {counts[k]} ({total ? Math.round((counts[k]! / total) * 100) : 0}%)
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
