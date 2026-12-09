import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MAILBOXES, getStaffMail, isDevStaff } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { moveStaffMailAction, replyStaffMailAction, setStaffMailStatusAction } from "@/lib/staff-mail-actions";
import { requireSession } from "@/lib/session";

export const metadata = { title: "KOBA mail" };

const time = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** One email: read it (as plain text), answer it from its mailbox, close it or move it to another mailbox. */
export default async function StaffMailView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string; error?: string; moved?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const s = await requireSession(`/me/mail/${id}`);
  if (!isDevStaff(s.userId)) redirect("/me/messages");
  const m = await getStaffMail(s.userId, id);
  if (!m) notFound();
  const box = MAILBOXES.find((b) => b.id === m.mailbox) ?? MAILBOXES[0];
  const files = (m.attachments ?? []) as { filename: string; size: number }[];
  return (
    <PublicShell>
      <Link href={`/me/mail?box=${m.mailbox}`} className="mb-3 inline-block text-sm underline">
        ← {box.label}
      </Link>
      {q.sent ? <p className="card mb-3 text-sm">Reply sent from {box.id}@koba.games.</p> : null}
      {q.moved ? <p className="card mb-3 text-sm">Moved to {box.label}.</p> : null}
      {q.error ? (
        <p className="card mb-3 border-koba-red text-sm" role="alert">
          {q.error.slice(0, 200)}
        </p>
      ) : null}
      <article className="card mb-3 flex flex-col gap-2 text-sm">
        <h1 className="font-display text-xl font-bold">{m.subject || "(no subject)"}</h1>
        <p className="text-soft">
          From <b className="text-white">{m.fromName || m.fromEmail}</b> {m.fromName ? <span className="text-muted">&lt;{m.fromEmail}&gt;</span> : null} · to {m.address} · {time(m.receivedAt)}
        </p>
        {m.authOk ? null : <p className="text-koba-red">⚠ This sender failed email checks (SPF/DKIM/DMARC). It may not be who it says. Don't click links or share account details.</p>}
        <pre className="rounded-lg bg-black/40 p-3 font-sans whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text || "(no text)"}</pre>
        {files.length ? <p className="text-xs text-muted">Attachments (open them in Resend): {files.map((f) => f.filename).join(", ")}</p> : null}
      </article>
      {m.replies.map((r) => (
        <div key={r.id} className="card mb-3 flex flex-col gap-1 text-sm">
          <p className="text-xs text-muted">
            Reply by staff <span className="font-mono">{r.staffId}</span> · {time(r.createdAt)}
          </p>
          <pre className="font-sans whitespace-pre-wrap [overflow-wrap:anywhere]">{r.text}</pre>
        </div>
      ))}
      <form action={replyStaffMailAction.bind(null, m.id)} className="card mb-3 flex flex-col gap-2 text-sm">
        <label htmlFor="reply" className="font-bold">
          Reply as KOBA {box.label} ({box.id}@koba.games)
        </label>
        <textarea id="reply" name="text" rows={6} required maxLength={20000} className="field min-h-32" />
        <div className="flex flex-wrap gap-2">
          <button name="close" value="1" className="btn-primary min-h-10 px-4">
            Send and close
          </button>
          <button name="close" value="0" className="btn-ghost min-h-10 px-4">
            Send
          </button>
        </div>
      </form>
      <div className="flex flex-wrap gap-2">
        <form action={setStaffMailStatusAction.bind(null, m.id)}>
          <button name="status" value={m.status === "open" ? "closed" : "open"} className="btn-ghost min-h-10 px-4">
            {m.status === "open" ? "Close without replying" : "Reopen"}
          </button>
        </form>
        <form action={moveStaffMailAction.bind(null, m.id)} className="flex gap-2">
          <select name="mailbox" defaultValue={m.mailbox} className="field min-h-10" aria-label="Move to mailbox">
            {MAILBOXES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
          <button className="btn-ghost min-h-10 px-4">Move</button>
        </form>
      </div>
    </PublicShell>
  );
}
