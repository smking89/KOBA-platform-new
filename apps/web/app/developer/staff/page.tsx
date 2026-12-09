import { notFound } from "next/navigation";
import { isDevStaff, prisma } from "@kobabot/core";
import { DevShell, Pill, Section } from "@/components/dev/DevShell";
import { requireDevSession } from "@/lib/dev-session";
import { devUrl } from "@/lib/dev-url";
import { suspendAction } from "../apps/actions";

export const metadata = { title: "Staff" };

/** KOBA staff only (STAFF_USER_IDS). Moves into admin.koba.games when that app exists. */
export default async function Staff({ searchParams }: { searchParams: Promise<{ q?: string; error?: string; saved?: string }> }) {
  const s = await requireDevSession("/staff");
  if (!isDevStaff(s.userId)) notFound();
  const { q, error, saved } = await searchParams;
  const term = q?.trim();
  const [apps, audit] = await Promise.all([
    prisma.devApp.findMany({
      where: term ? { OR: [{ name: { contains: term, mode: "insensitive" } }, { id: term }, { ownerId: term }] } : {},
      include: { _count: { select: { keys: { where: { revokedAt: null } }, grants: { where: { status: "approved" } } } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.devAudit.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  return (
    <DevShell active="/apps" title="Staff" intro="Suspend apps that break the rules. Suspending stops every key and token at once; every action is logged.">
      {error ? <p role="alert" className="card mb-3 text-sm">{error}</p> : null}
      {saved ? <p className="card mb-3 text-sm">Saved.</p> : null}
      <p className="card mb-3 text-sm">
        KOBAbot Pro and Max keys: <a href={devUrl("/staff/licenses")} className="font-semibold text-koba-gold hover:text-white">Licence keys</a>
      </p>
      <form className="card mb-4 flex gap-2">
        <input name="q" defaultValue={term} placeholder="App name, app id or owner's Discord id" className="field flex-1" aria-label="Search apps" />
        <button className="btn-ghost min-h-10 px-4 text-sm">Search</button>
      </form>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-3">
          {apps.map((a) => (
            <article key={a.id} className="card space-y-2 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <b className="font-display text-lg text-white">{a.name}</b>
                <Pill tone={a.status === "active" ? "green" : "plain"}>{a.status}</Pill>
                <span className="text-xs text-muted">owner {a.ownerId} · {a._count.keys} keys · {a._count.grants} servers</span>
              </p>
              {a.suspendedReason ? <p className="text-soft">Reason: {a.suspendedReason}</p> : null}
              <form action={suspendAction.bind(null, a.id)} className="flex flex-wrap gap-2">
                {a.status === "active" ? (
                  <>
                    <input type="hidden" name="suspend" value="1" />
                    <input name="reason" required minLength={3} maxLength={300} placeholder="Why (the developer sees this)" className="field min-w-0 flex-1 text-sm" />
                    <button className="btn-primary min-h-10 px-4 text-sm">Suspend</button>
                  </>
                ) : (
                  <>
                    <input type="hidden" name="suspend" value="0" />
                    <button className="btn-ghost min-h-10 px-4 text-sm">Lift suspension</button>
                  </>
                )}
              </form>
            </article>
          ))}
        </div>
        <Section title="Audit log">
          <ul className="space-y-1.5 text-xs">
            {audit.map((e) => (
              <li key={e.id}>
                <code className="text-white">{e.action}</code> by {e.actorId}
                {e.appId ? ` · app ${e.appId.slice(-6)}` : ""} · {e.createdAt.toISOString().slice(0, 16).replace("T", " ")}
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </DevShell>
  );
}
