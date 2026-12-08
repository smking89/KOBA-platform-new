import { SERVER_MODULES, layoutSize, moduleRemoval, parseLayout, prisma, type Layout } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Field, PageHeader } from "@/components/Form";
import { Icon, type IconName } from "@/components/Icon";
import { JobList } from "@/components/JobList";
import { ModuleWizard } from "@/components/ModuleWizard";
import { applyTemplate, deleteTemplate, saveCurrentAsTemplate, uploadTemplate } from "../setup-actions";
import { addModuleAction, buildModulesAction, removeModuleAction, saveModulesTemplateAction } from "./module-actions";

export const metadata = { title: "Server templates" };

export default async function Templates({
  params,
  searchParams,
}: {
  params: Promise<{ guildId: string }>;
  searchParams: Promise<{ error?: string; saved?: string; started?: string }>;
}) {
  const { guildId } = await params;
  const { error, saved, started } = await searchParams;
  await requireGuild(guildId);
  const [guild, custom, jobs] = await Promise.all([
    prisma.guild.findUniqueOrThrow({ where: { id: guildId }, select: { modules: true, roleColors: true } }),
    prisma.guildTemplate.findMany({ where: { guildId }, orderBy: { updatedAt: "desc" } }),
    prisma.guildJob.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const official = !!process.env.KOBA_OFFICIAL_GUILD_ID && process.env.KOBA_OFFICIAL_GUILD_ID === guildId;
  const base = `/dashboard/${guildId}/templates`;
  return (
    <>
      <PageHeader title="Server templates" subtitle="Create coloured roles, categories, channels and permissions in one tap. Nothing you already have is deleted." />
      {error ? <p className="card mb-3 border-koba-red text-sm">{error}</p> : null}
      {saved ? <Notice>Saved “{saved}”.</Notice> : null}
      {started ? <Notice>KOBAbot is building your server. This takes about a minute.</Notice> : null}
      <JobList jobs={jobs} />

      <h2 className="mt-6 mb-2 text-sm font-bold uppercase tracking-wider text-muted">Build with modules</h2>
      <ModuleWizard
        initial={guild.modules}
        colors={(guild.roleColors ?? {}) as Record<string, string>}
        official={official}
        build={buildModulesAction.bind(null, guildId)}
        save={saveModulesTemplateAction.bind(null, guildId)}
      />

      {guild.modules.length ? (
        <>
          <h2 className="mt-8 mb-2 text-sm font-bold uppercase tracking-wider text-muted">Modules on this server</h2>
          <ul className="grid gap-2 md:grid-cols-2">
            {SERVER_MODULES.map((m) => {
              const on = guild.modules.includes(m.id);
              const plan = on && !m.required ? moduleRemoval(guild.modules, m.id) : null;
              return (
                <li key={m.id} className="card flex items-center gap-3">
                  <Icon name={m.icon as IconName} size={22} active={on} className={on ? "" : "text-white"} />
                  <span className="flex-1">
                    <span className="block font-bold">{m.name}</span>
                    <span className="text-xs text-muted">{m.required ? "Always on" : on ? "On" : "Off"}</span>
                  </span>
                  {m.required ? null : on ? (
                    <form action={removeModuleAction.bind(null, guildId, m.id)}>
                      <ConfirmButton
                        message={`Remove ${m.name}? KOBAbot deletes ${plan!.channels.map((c) => `#${c.name}`).join(", ") || "nothing"}${plan!.categories.length ? ` and the ${plan!.categories.join(", ")} category` : ""}. Roles are kept. Messages in those channels are lost.`}
                        className="btn-ghost"
                      >
                        <Icon name="minus" size={18} /> Remove
                      </ConfirmButton>
                    </form>
                  ) : (
                    <form action={addModuleAction.bind(null, guildId, m.id)}>
                      <button className="btn-ghost">
                        <Icon name="plus" size={18} /> Add
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <h2 className="mt-8 mb-2 text-sm font-bold uppercase tracking-wider text-muted">Your templates</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {custom.length === 0 ? <div className="card text-sm text-muted">Save your current server as a template, or upload one.</div> : null}
        {custom.map((t) => (
          <TemplateCard key={t.id} name={t.name} subtitle={`Saved ${t.updatedAt.toLocaleDateString()}`} description={t.description} layout={parseLayout(t.layout)}>
            <form action={applyTemplate.bind(null, guildId, { customTemplateId: t.id })} className="flex-1">
              <ConfirmButton message={`Apply ${t.name}?`} className="btn-primary w-full">
                Apply
              </ConfirmButton>
            </form>
            <a href={`${base}/${t.id}/download`} className="btn-ghost" aria-label={`Download ${t.name}`}>
              <Icon name="download" size={20} />
            </a>
            <form action={deleteTemplate.bind(null, guildId, t.id)}>
              <ConfirmButton message={`Delete ${t.name}?`} className="btn-ghost text-koba-red">
                <Icon name="close" size={20} />
                <span className="sr-only">Delete</span>
              </ConfirmButton>
            </form>
          </TemplateCard>
        ))}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <form action={saveCurrentAsTemplate.bind(null, guildId)} className="card space-y-3">
          <h3 className="font-bold">Save this server as a template</h3>
          <Field label="Name">
            <input name="name" required maxLength={60} placeholder="My layout" className="field" />
          </Field>
          <Field label="Description">
            <input name="description" maxLength={200} className="field" />
          </Field>
          <button className="btn-ghost w-full">Save template</button>
        </form>
        <form action={uploadTemplate.bind(null, guildId)} className="card space-y-3">
          <h3 className="font-bold">Upload a template file</h3>
          <Field label="Template file (.json)">
            <input name="file" type="file" accept="application/json,.json" required className="field file:mr-3 file:rounded-md file:border-0 file:bg-koba-red file:px-3 file:py-1.5 file:text-white" />
          </Field>
          <Field label="Name (optional)">
            <input name="name" maxLength={60} className="field" />
          </Field>
          <button className="btn-ghost w-full">
            <Icon name="upload" size={20} /> Upload
          </button>
        </form>
      </div>
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm">
      <Icon name="check" size={18} className="shrink-0 text-white" /> {children}
    </p>
  );
}

function TemplateCard({
  name,
  subtitle,
  description,
  layout,
  official,
  children,
}: {
  name: string;
  subtitle: string;
  description: string;
  layout: Layout;
  official?: boolean;
  children: React.ReactNode;
}) {
  const size = layoutSize(layout);
  return (
    <article className="card flex flex-col gap-3">
      <div>
        <h3 className="flex items-center gap-2 font-bold">
          <Icon name="templates" size={20} className="text-white" />
          {name}
          {official ? <span className="rounded-full bg-koba-red px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">Official</span> : null}
        </h3>
        <p className="text-xs text-muted">{subtitle}</p>
      </div>
      {description ? <p className="text-sm text-neutral-300">{description}</p> : null}
      <ul className="flex flex-wrap gap-1.5" aria-label="Roles">
        {layout.roles.slice(0, 10).map((r) => (
          <li key={r.name} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs">
            <span className="size-2 rounded-full" style={{ backgroundColor: r.color }} aria-hidden />
            {r.name}
          </li>
        ))}
        {layout.roles.length > 10 ? <li className="text-xs text-muted">+{layout.roles.length - 10} more</li> : null}
      </ul>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">
          {size.roles} roles · {size.categories} categories · {size.channels} channels
        </summary>
        <ul className="mt-2 space-y-1.5">
          {layout.categories.map((c) => (
            <li key={c.name}>
              <span className="text-xs font-bold uppercase tracking-wide text-muted">{c.name}</span>
              <span className="flex flex-wrap gap-x-3 gap-y-1 text-neutral-300">
                {c.channels.map((ch) => (
                  <span key={ch.name} className="inline-flex items-center gap-1">
                    <Icon name={ch.type === "voice" ? "voice" : ch.type === "announcement" ? "announce" : "channel"} size={14} className="text-muted" />
                    {ch.name}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </details>
      <div className="mt-auto flex gap-2">{children}</div>
    </article>
  );
}
