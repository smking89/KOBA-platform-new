import { FEATURES, getFeatureSettings } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildRoles } from "@/lib/discord";
import { PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { saveFeatures } from "../setup-actions";

export const metadata = { title: "Feature switches" };

export default async function Features({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { guildId } = await params;
  const { saved } = await searchParams;
  await requireGuild(guildId);
  const [roles, s] = await Promise.all([getGuildRoles(guildId), getFeatureSettings(guildId)]);
  const pickable = roles.filter((r) => r.id !== guildId);
  return (
    <>
      <PageHeader title="Feature switches" subtitle="Turn a feature off for the whole server, or let only some roles use it. No roles picked means everyone. Staff always pass a role lock. The same switches are in Discord: /server panel." />
      {saved ? (
        <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm">
          <Icon name="check" size={18} className="text-white" /> Saved.
        </p>
      ) : null}
      <form action={saveFeatures.bind(null, guildId)} className="space-y-3">
        {FEATURES.map((f) => {
          const on = !s.off.includes(f.id);
          const picked = s.roles[f.id] ?? [];
          return (
            <section key={f.id} className="card space-y-3">
              <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-bold">{f.name}</span>
                  <span className="block text-sm text-muted">{f.description}</span>
                </span>
                <input type="checkbox" name={`on_${f.id}`} value="1" defaultChecked={on} className="size-6 shrink-0 accent-koba-red" aria-label={`${f.name} on`} />
              </label>
              {pickable.length ? (
                <details>
                  <summary className="cursor-pointer text-sm text-muted">{picked.length ? `Only ${picked.length} role${picked.length === 1 ? "" : "s"}` : "Everyone can use it"}</summary>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {pickable.map((r) => (
                      <label key={r.id} className="cursor-pointer">
                        <input type="checkbox" name={`roles_${f.id}`} value={r.id} defaultChecked={picked.includes(r.id)} className="peer sr-only" />
                        <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:ring-1 peer-checked:ring-white peer-checked:font-bold peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red">
                          <span className="size-2.5 rounded-full" style={{ backgroundColor: r.color ? `#${r.color.toString(16).padStart(6, "0")}` : "#99AAB5" }} aria-hidden />
                          {r.name}
                        </span>
                      </label>
                    ))}
                  </div>
                </details>
              ) : null}
            </section>
          );
        })}
        <button className="btn-primary w-full sm:w-auto">Save switches</button>
      </form>
    </>
  );
}
