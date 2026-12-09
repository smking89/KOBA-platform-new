import Link from "next/link";
import { redirect } from "next/navigation";
import { MAILBOXES, isDevStaff, isMailbox, listStaffMail, staffMailCounts } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { requireSession } from "@/lib/session";

export const metadata = { title: "KOBA mail" };

const time = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** KOBA staff: email sent to support@, admin@, creator@, partner@, biz@, safety@ and legal@koba.games, one tab each. */
export default async function StaffMailPage({ searchParams }: { searchParams: Promise<{ box?: string; closed?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/me/mail");
  if (!isDevStaff(s.userId)) redirect("/me/messages");
  const box = q.box && isMailbox(q.box) ? q.box : "support";
  const closed = q.closed === "1";
  const [counts, mails] = await Promise.all([staffMailCounts(s.userId), listStaffMail(s.userId, box, closed ? "closed" : "open")]);
  const current = MAILBOXES.find((m) => m.id === box)!;
  return (
    <PublicShell>
      <h1 className="mb-4 font-display text-2xl font-bold uppercase">KOBA mail</h1>
      <nav className="mb-4 flex flex-wrap gap-2">
        {MAILBOXES.map((m) => (
          <Link key={m.id} href={`/me/mail?box=${m.id}`} className={`${m.id === box ? "btn-primary" : "btn-ghost"} min-h-10 px-3 text-sm`}>
            {m.label}
            {counts[m.id] ? ` (${counts[m.id]})` : ""}
          </Link>
        ))}
      </nav>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-soft">
          <b className="text-white">{current.id}@koba.games</b> · {current.about}
        </p>
        <Link href={`/me/mail?box=${box}${closed ? "" : "&closed=1"}`} className="underline">
          {closed ? "Show open" : "Show closed"}
        </Link>
      </div>
      {mails.length === 0 ? <p className="card text-sm text-soft">{closed ? "No closed email here." : "Nothing waiting. All caught up."}</p> : null}
      <ul className="flex flex-col gap-2">
        {mails.map((m) => (
          <li key={m.id}>
            <Link href={`/me/mail/${m.id}`} className="card flex flex-col gap-1 text-sm hover:border-white/40">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <b className="truncate">{m.subject || "(no subject)"}</b>
                <span className="text-xs text-muted">{time(m.receivedAt)}</span>
              </span>
              <span className="text-soft">
                {m.fromName ? `${m.fromName} · ` : ""}
                {m.fromEmail}
                {m.address !== `${box}@koba.games` ? ` · sent to ${m.address}` : ""}
                {m._count.replies ? ` · ${m._count.replies} ${m._count.replies === 1 ? "reply" : "replies"}` : ""}
                {m.authOk ? "" : " · ⚠ sender not verified"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </PublicShell>
  );
}
