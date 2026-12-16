import { prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildRoles, getTextChannels } from "@/lib/discord";
import { Empty, Field, PageHeader } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { createGiveawayAction, endGiveawayAction } from "../community-actions";

export const metadata = { title: "Giveaways" };

const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC";

export default async function Giveaways({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [running, ended, roles, channels] = await Promise.all([
    prisma.giveaway.findMany({ where: { guildId, status: "open" }, orderBy: { endsAt: "asc" }, take: 50 }),
    prisma.giveaway.findMany({ where: { guildId, status: { in: ["ended", "cancelled"] } }, orderBy: { endsAt: "desc" }, take: 20 }),
    getGuildRoles(guildId),
    getTextChannels(guildId),
  ]);
  const channelName = (id: string) => channels.find((c) => c.id === id)?.name ?? "deleted channel";
  return (
    <>
      <PageHeader title="Giveaways" subtitle="Players press Enter; KOBAbot draws the winners when it ends and posts them. Staff can also use /server giveaway in Discord." />
      <Notice saved={q.saved} error={q.error} map={{ "1": "Done. KOBAbot posts or updates it in Discord within 15 seconds." }} />
      <form action={createGiveawayAction.bind(null, guildId)} className="card space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Start a giveaway</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prize">
            <input name="prize" required maxLength={100} placeholder="e.g. AK kit + 5,000 coins" className="field" />
          </Field>
          <Field label="Channel">
            <Select name="channelId" defaultValue={channels[0]?.id ?? ""} className="field">
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="How long" hint="Like 30m, 2h or 3d. Up to 30 days.">
            <input name="duration" required maxLength={20} defaultValue="1d" className="field w-40" />
          </Field>
          <Field label="Winners">
            <input name="winners" type="number" min={1} max={20} defaultValue={1} className="field w-40" />
          </Field>
          <Field label="Who can enter">
            <Select name="roleId" defaultValue="" className="field">
              <option value="">Everyone</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  Only @{r.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Details (optional)">
          <textarea name="details" rows={2} maxLength={500} className="field" />
        </Field>
        <button className="btn-primary w-full sm:w-auto">Start giveaway</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Running ({running.length})</h2>
        {running.length === 0 ? <Empty>No giveaways running.</Empty> : null}
        <ul className="space-y-2">
          {running.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{g.prize}</span>
                <span className="block text-xs text-muted">
                  #{channelName(g.channelId)} · {g.entries.length} entered · {g.winnerCount} winner{g.winnerCount === 1 ? "" : "s"} · ends {when(g.endsAt)}
                </span>
              </span>
              <form action={endGiveawayAction.bind(null, guildId, g.id)}>
                <button className="btn-ghost">End now</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      {ended.length ? (
        <section className="card mt-4 space-y-2">
          <h2 className="font-display text-lg font-bold title-shadow">Finished</h2>
          <ul className="space-y-1 text-sm">
            {ended.map((g) => (
              <li key={g.id}>
                <span className="font-bold">{g.prize}</span> · {g.status === "cancelled" ? "cancelled" : `${g.winnerIds.length} winner${g.winnerIds.length === 1 ? "" : "s"} from ${g.entries.length} entries`}{" "}
                <span className="text-muted">· {when(g.endsAt)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">To reroll a winner, use the Reroll button KOBAbot showed when the giveaway started.</p>
        </section>
      ) : null}
    </>
  );
}
