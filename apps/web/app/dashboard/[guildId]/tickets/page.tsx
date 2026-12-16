import { getTicketSettings, prisma, ticketName } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getCategories, getGuildRoles, getTextChannels } from "@/lib/discord";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { saveTicketsAction } from "../community-actions";

export const metadata = { title: "Support tickets" };

export default async function Tickets({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  const { guild } = await requireGuild(guildId);
  const [settings, open, closed, roles, channels, categories] = await Promise.all([
    getTicketSettings(guildId),
    prisma.ticket.findMany({ where: { guildId, status: "open" }, orderBy: { createdAt: "asc" }, take: 100 }),
    prisma.ticket.findMany({ where: { guildId, status: "closed" }, orderBy: { closedAt: "desc" }, take: 25 }),
    getGuildRoles(guildId),
    getTextChannels(guildId),
    getCategories(guildId),
  ]);
  const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC";
  return (
    <>
      <PageHeader title="Support tickets" subtitle="Players open a private channel with staff. Post the panel with /server post → Support tickets, or players use /menu → Support." />
      <Notice saved={q.saved} error={q.error} map={{}} />
      <form action={saveTicketsAction.bind(null, guildId)} className="space-y-4">
        <section className="card space-y-3">
          <Toggle name="enabled" label="Tickets are on" defaultChecked={settings.enabled} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ticket category" hint="New ticket channels go in this category.">
              <Select name="categoryId" defaultValue={settings.categoryId ?? ""} className="field">
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Transcript channel" hint="Closed tickets post a transcript here, then the ticket channel is deleted. None = the channel is kept and locked.">
              <Select name="logChannelId" defaultValue={settings.logChannelId ?? ""} className="field">
                <option value="">Keep closed tickets</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Open tickets per player" hint="1 to 5.">
              <input name="maxOpen" type="number" min={1} max={5} defaultValue={settings.maxOpen} className="field w-40" />
            </Field>
          </div>
        </section>
        <section className="card space-y-3">
          <h2 className="font-bold">Who sees tickets</h2>
          <p className="text-sm text-muted">Your staff roles (Settings) always see every ticket. Add more roles here, like Support.</p>
          <div className="flex flex-wrap gap-2">
            {roles.map((r) => (
              <label key={r.id} className="cursor-pointer">
                <input type="checkbox" name="supportRoleIds" value={r.id} defaultChecked={settings.supportRoleIds.includes(r.id) || guild.staffRoleIds.includes(r.id)} disabled={guild.staffRoleIds.includes(r.id)} className="peer sr-only" />
                <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:font-bold peer-checked:text-white peer-checked:ring-1 peer-checked:ring-white peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red">
                  {r.name}
                  {guild.staffRoleIds.includes(r.id) ? <span className="text-xs text-muted">(staff)</span> : null}
                </span>
              </label>
            ))}
          </div>
        </section>
        <section className="card space-y-3">
          <Field label="Topics" hint="One per line, up to 10. Players pick one when they open a ticket.">
            <textarea name="topics" rows={5} defaultValue={settings.topics.join("\n")} className="field" />
          </Field>
          <Field label="Welcome message" hint="Shown at the top of every new ticket.">
            <textarea name="welcome" rows={3} maxLength={1000} defaultValue={settings.welcome} className="field" />
          </Field>
        </section>
        <button className="btn-primary w-full sm:w-auto">Save</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Open tickets ({open.length})</h2>
        {open.length === 0 ? <Empty>No open tickets.</Empty> : null}
        <ul className="space-y-2">
          {open.map((t) => (
            <li key={t.id} className="rounded-2xl border border-line p-3">
              {t.channelId ? (
                <a href={`https://discord.com/channels/${guildId}/${t.channelId}`} target="_blank" rel="noopener noreferrer" className="font-bold underline">
                  {ticketName(t.number)}
                </a>
              ) : (
                <span className="font-bold">{ticketName(t.number)}</span>
              )}{" "}
              · {t.topic}
              <span className="block text-sm text-soft">{t.subject}</span>
              <span className="block text-xs text-muted">
                Opened {when(t.createdAt)} · {t.claimedBy ? "claimed" : "waiting for staff"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {closed.length ? (
        <section className="card mt-4 space-y-3">
          <h2 className="font-display text-lg font-bold title-shadow">Recently closed</h2>
          <ul className="space-y-1 text-sm">
            {closed.map((t) => (
              <li key={t.id}>
                <span className="font-bold">{ticketName(t.number)}</span> · {t.topic} · {t.subject} <span className="text-muted">· {t.closedAt ? when(t.closedAt) : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
