import { requireGuild } from "@/lib/session";
import { getGuildRoles, getTextChannels } from "@/lib/discord";
import { Field, PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { saveSettings } from "../setup-actions";
import { Select } from "@/components/Select";

export const metadata = { title: "Settings" };

export default async function Settings({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { guildId } = await params;
  const { saved } = await searchParams;
  const { guild } = await requireGuild(guildId);
  const [roles, channels] = await Promise.all([getGuildRoles(guildId), getTextChannels(guildId)]);
  return (
    <>
      <PageHeader title="Settings" subtitle="Who counts as staff, and what linking a gamertag gives." />
      {saved ? (
        <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm">
          <Icon name="check" size={18} className="text-white" /> Saved.
        </p>
      ) : null}
      <form action={saveSettings.bind(null, guildId)} className="space-y-4">
        <section className="card space-y-3">
          <h2 className="font-bold">Staff roles</h2>
          <p className="text-sm text-muted">These roles can use the Staff panel. People with Manage Server always can.</p>
          {roles.length === 0 ? <p className="text-sm text-muted">No roles found. Is KOBAbot in your server?</p> : null}
          <div className="flex flex-wrap gap-2">
            {roles.map((r) => (
              <label key={r.id} className="cursor-pointer">
                <input type="checkbox" name="staffRoleIds" value={r.id} defaultChecked={guild.staffRoleIds.includes(r.id)} className="peer sr-only" />
                <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:ring-1 peer-checked:ring-white peer-checked:font-bold peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: r.color ? `#${r.color.toString(16).padStart(6, "0")}` : "#99AAB5" }} aria-hidden />
                  {r.name}
                </span>
              </label>
            ))}
          </div>
        </section>
        <section className="card grid gap-4 sm:grid-cols-2">
          <Field label="Link role" hint="Given to members when they link their gamertag. KOBAbot's role must be above it.">
            <Select name="linkRoleId" defaultValue={guild.linkRoleId ?? ""} className="field">
              <option value="">None</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  @{r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Staff log channel" hint="Where staff actions are posted.">
            <Select name="logChannelId" defaultValue={guild.logChannelId ?? ""} className="field">
              <option value="">No log</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
            </Select>
          </Field>
        </section>
        <button className="btn-primary w-full sm:w-auto">Save settings</button>
      </form>
    </>
  );
}
