import Link from "next/link";
import { MAX_APPS_PER_DEV, isDevStaff, prisma } from "@kobabot/core";
import { Field } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { DevShell, Pill } from "@/components/dev/DevShell";
import { requireDevSession } from "@/lib/dev-session";
import { devUrl } from "@/lib/dev-url";
import { createAppAction } from "./actions";

export const metadata = { title: "Your apps" };

export default async function Apps({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const s = await requireDevSession("/apps");
  const { error } = await searchParams;
  const apps = await prisma.devApp.findMany({ where: { ownerId: s.userId }, include: { _count: { select: { keys: { where: { revokedAt: null } }, webhooks: true } } }, orderBy: { createdAt: "desc" } });
  return (
    <DevShell
      active="/apps"
      title="Your apps"
      intro="Each app has its own keys, webhooks, limits and usage."
      action={isDevStaff(s.userId) ? <Link href={devUrl("/staff")} className="btn-ghost min-h-10 px-3 text-sm">Staff</Link> : undefined}
    >
      {error ? (
        <p role="alert" className="card mb-3 text-sm">
          {error}
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          {apps.length ? (
            apps.map((a) => (
              <Link key={a.id} href={devUrl(`/apps/${a.id}`)} className="card flex items-center gap-3 hover:border-white">
                <Icon name="key" size={24} className="text-white" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">
                    {a.name} {a.status === "suspended" ? <Pill>suspended</Pill> : null}
                  </p>
                  <p className="truncate text-sm text-soft">{a.description || "No description"}</p>
                </div>
                <p className="text-right text-xs text-muted">
                  {a._count.keys} keys
                  <br />
                  {a._count.webhooks} webhooks
                </p>
                <Icon name="next" size={20} className="text-white" />
              </Link>
            ))
          ) : (
            <div className="card text-center text-sm text-soft">No apps yet. Make one to get your first key.</div>
          )}
        </div>
        <form action={createAppAction} className="card space-y-3 self-start">
          <h2 className="font-display text-lg font-bold">New app</h2>
          <Field label="Name">
            <input name="name" required minLength={2} maxLength={40} className="field" placeholder="My server stats bot" />
          </Field>
          <Field label="What it does" hint="Server owners see this when you ask for access.">
            <textarea name="description" maxLength={300} rows={3} className="field" />
          </Field>
          <Field label="Website (optional)">
            <input name="website" type="url" className="field" placeholder="https://" />
          </Field>
          <button className="btn-primary w-full" disabled={apps.length >= MAX_APPS_PER_DEV}>
            <Icon name="plus" size={18} /> Make app
          </button>
        </form>
      </div>
    </DevShell>
  );
}
