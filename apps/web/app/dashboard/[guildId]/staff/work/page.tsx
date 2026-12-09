import { STAFF_ROLES, prisma, staffRoleLabel } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Field, PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { Notice, StaffTabs } from "../ui";
import { assignmentStatusAction, createAssignmentAction, deleteRuleAction, saveRuleAction } from "../actions";
import { Select } from "@/components/Select";

export const metadata = { title: "Staff rules and assignments" };

function RoleChips({ picked = [] }: { picked?: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {STAFF_ROLES.map((r) => (
        <label key={r.id} className="cursor-pointer">
          <input type="checkbox" name="roles" value={r.id} defaultChecked={picked.includes(r.id)} className="peer sr-only" />
          <span className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:ring-1 peer-checked:ring-white peer-checked:font-bold peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red">{r.label}</span>
        </label>
      ))}
    </div>
  );
}

export default async function StaffWork({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [rules, assignments, staff] = await Promise.all([
    prisma.staffRule.findMany({ where: { guildId }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    prisma.staffAssignment.findMany({ where: { guildId, status: { in: ["open", "done"] } }, orderBy: [{ status: "desc" }, { createdAt: "desc" }], take: 100, include: { staff: { select: { username: true } } } }),
    prisma.staffMember.findMany({ where: { guildId, status: { in: ["active", "invited"] } }, orderBy: { username: "asc" } }),
  ]);
  const names = new Map(staff.map((s) => [s.id, s.username]));
  const forWho = (a: (typeof assignments)[number]) => (a.staff ? a.staff.username : a.roles.length ? a.roles.map(staffRoleLabel).join(", ") : "Everyone");

  return (
    <>
      <PageHeader title="Staff" subtitle="Rules every staff member reads when they join, and assignments they tick off from their staff page." />
      <StaffTabs guildId={guildId} active="work" />
      <Notice saved={q.saved} error={q.error} map={{}} />

      <section className="card space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="flag" size={22} /> Assignments
        </h2>
        {assignments.length === 0 ? <p className="text-sm text-muted">None yet.</p> : null}
        <ul className="space-y-2">
          {assignments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start gap-3 rounded-2xl border border-line bg-[#0d1433] p-3">
              <Icon name={a.status === "done" ? "check" : "clock"} size={20} className={a.status === "done" ? "text-koba-green" : "text-white"} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{a.title}</span>
                <span className="block text-xs text-muted">
                  For {forWho(a)}
                  {a.dueAt ? ` · due ${a.dueAt.toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}
                  {a.status === "done" ? ` · done by ${names.get(a.doneBy ?? "") ?? "staff"}${a.doneNote ? `: ${a.doneNote}` : ""}` : ""}
                </span>
                {a.details ? <span className="mt-1 block whitespace-pre-line text-sm text-soft">{a.details}</span> : null}
              </span>
              <form action={assignmentStatusAction.bind(null, guildId, a.id, a.status === "done" ? "open" : "cancelled")}>
                <button className="btn-ghost min-h-10 text-sm">{a.status === "done" ? "Reopen" : "Cancel"}</button>
              </form>
            </li>
          ))}
        </ul>
        <form action={createAssignmentAction.bind(null, guildId)} className="space-y-3 border-t border-line pt-3">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="plus" size={18} /> New assignment
          </p>
          <Field label="Title">
            <input name="title" required maxLength={120} placeholder="Check the reports channel" className="field" />
          </Field>
          <Field label="Details">
            <textarea name="details" maxLength={2000} rows={3} className="field" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="For">
              <Select name="who" defaultValue="" className="field">
                <option value="">Everyone on staff</option>
                {STAFF_ROLES.map((r) => (
                  <option key={r.id} value={`role:${r.id}`}>
                    Every {r.label}
                  </option>
                ))}
                {staff.map((s) => (
                  <option key={s.id} value={`staff:${s.id}`}>
                    {s.username}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Due (optional, UTC)">
              <input name="dueAt" type="datetime-local" className="field" />
            </Field>
          </div>
          <button className="btn-primary w-full sm:w-auto">Add assignment</button>
        </form>
      </section>

      <section className="card mt-4 space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="book" size={22} /> Staff rules
        </h2>
        {rules.length === 0 ? <p className="text-sm text-muted">No rules yet.</p> : null}
        <ul className="space-y-2">
          {rules.map((r) => (
            <li key={r.id} className="rounded-2xl border border-line bg-[#0d1433] p-3">
              <details>
                <summary className="min-h-10 cursor-pointer py-2">
                  <span className="font-bold">{r.title}</span>
                  <span className="ml-2 text-xs text-muted">{r.roles.length ? r.roles.map(staffRoleLabel).join(", ") : "Everyone"}</span>
                </summary>
                <form action={saveRuleAction.bind(null, guildId, r.id)} className="space-y-3 pt-2">
                  <Field label="Title">
                    <input name="title" required maxLength={100} defaultValue={r.title} className="field" />
                  </Field>
                  <Field label="Rule">
                    <textarea name="body" maxLength={2000} rows={3} defaultValue={r.body} className="field" />
                  </Field>
                  <p className="text-sm font-semibold">For roles (none = everyone)</p>
                  <RoleChips picked={r.roles} />
                  <Field label="Order">
                    <input name="order" type="number" defaultValue={r.order} className="field w-28" />
                  </Field>
                  <button className="btn-primary w-full sm:w-auto">Save rule</button>
                </form>
                <form action={deleteRuleAction.bind(null, guildId, r.id)} className="pt-2">
                  <button className="btn-ghost min-h-10 text-sm text-koba-red">Delete rule</button>
                </form>
              </details>
            </li>
          ))}
        </ul>
        <form action={saveRuleAction.bind(null, guildId, null)} className="space-y-3 border-t border-line pt-3">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="plus" size={18} /> New rule
          </p>
          <Field label="Title">
            <input name="title" required maxLength={100} placeholder="Be on time for your shift" className="field" />
          </Field>
          <Field label="Rule">
            <textarea name="body" maxLength={2000} rows={3} className="field" />
          </Field>
          <p className="text-sm font-semibold">For roles (none = everyone)</p>
          <RoleChips />
          <input type="hidden" name="order" value={rules.length} />
          <button className="btn-primary w-full sm:w-auto">Add rule</button>
        </form>
      </section>
    </>
  );
}
