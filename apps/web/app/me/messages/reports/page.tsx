import { redirect } from "next/navigation";
import { isDevStaff, openDmReports } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { handleDmReportAction } from "@/lib/dm-actions";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Message reports" };

const time = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** KOBA staff: reported messages, oldest first, with a copy of what was sent. */
export default async function DmReports() {
  const s = await requireSession("/me/messages/reports");
  if (!isDevStaff(s.userId)) redirect("/me/messages");
  const reports = await openDmReports();
  return (
    <PublicShell active="/me/messages">
      <h1 className="mb-4 font-display text-2xl font-bold uppercase">Message reports</h1>
      {reports.length === 0 ? <p className="card text-sm text-soft">No open reports.</p> : null}
      <ul className="flex flex-col gap-3">
        {reports.map((r) => (
          <li key={r.id} className="card flex flex-col gap-2 text-sm">
            <p>
              <b>{r.reason}</b> · reported {time(r.at)}
            </p>
            <p className="text-soft">
              From <b className="text-white">{r.sender.name}</b> <span className="font-mono text-xs text-muted">({r.sender.userId})</span>, sent {time(r.sentAt)}. Reported by {r.reporter.name}{" "}
              <span className="font-mono text-xs text-muted">({r.reporter.userId})</span>.
            </p>
            <pre className="rounded-lg bg-black/40 p-3 font-sans whitespace-pre-wrap [overflow-wrap:anywhere]">{r.snapshot}</pre>
            <form action={handleDmReportAction.bind(null, r.id)} className="flex flex-wrap gap-2">
              <button name="outcome" value="actioned" className="btn-primary min-h-10 px-4">
                Dealt with
              </button>
              <button name="outcome" value="dismissed" className="btn-ghost min-h-10 px-4">
                Dismiss
              </button>
            </form>
          </li>
        ))}
      </ul>
    </PublicShell>
  );
}
