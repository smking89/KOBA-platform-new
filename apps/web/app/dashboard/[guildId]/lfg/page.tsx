import { getLfgSettings, openLfgPosts } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildRoles, getTextChannels } from "@/lib/discord";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { closeLfgAction, saveLfgAction } from "../community-actions";

export const metadata = { title: "Looking for group" };

export default async function Lfg({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [settings, posts, roles, channels] = await Promise.all([getLfgSettings(guildId), openLfgPosts(guildId, 50), getGuildRoles(guildId), getTextChannels(guildId)]);
  return (
    <>
      <PageHeader title="Looking for group" subtitle="Players post what they're doing and others join with a button. Post the panel with /server post → Looking for group, or players use /menu." />
      <Notice saved={q.saved} error={q.error} map={{}} />
      <form action={saveLfgAction.bind(null, guildId)} className="card space-y-3">
        <Toggle name="enabled" label="Looking for group is on" defaultChecked={settings.enabled} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="LFG channel" hint="New groups are posted here. None = the channel the player is in.">
            <Select name="channelId" defaultValue={settings.channelId ?? ""} className="field">
              <option value="">Where the player is</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ping role" hint="Mentioned on every new group, if set.">
            <Select name="pingRoleId" defaultValue={settings.pingRoleId ?? ""} className="field">
              <option value="">No ping</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  @{r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Biggest group" hint="2 to 25 players.">
            <input name="maxSize" type="number" min={2} max={25} defaultValue={settings.maxSize} className="field w-40" />
          </Field>
          <Field label="Groups close after (hours)" hint="1 to 72.">
            <input name="expiryHours" type="number" min={1} max={72} defaultValue={settings.expiryHours} className="field w-40" />
          </Field>
        </div>
        <button className="btn-primary w-full sm:w-auto">Save</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Open groups ({posts.length})</h2>
        {posts.length === 0 ? <Empty>No open groups right now.</Empty> : null}
        <ul className="space-y-2">
          {posts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{p.title}</span>
                <span className="block text-xs text-muted">
                  {p.members.length}/{p.size} players · ends {p.expiresAt.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC
                </span>
              </span>
              <form action={closeLfgAction.bind(null, guildId, p.id)}>
                <button className="btn-ghost">Close</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
