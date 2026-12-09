import Link from "next/link";
import { isDevStaff, listDmConversations } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { Icon } from "@/components/Icon";
import { PendingButton } from "@/components/PendingButton";
import { DmAvatar } from "@/components/dm/Avatar";
import { LiveRefresh } from "@/components/dm/LiveRefresh";
import { openChatAction } from "@/lib/dm-actions";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Messages" };

const when = (d: Date) => {
  const mins = Math.round((Date.now() - d.getTime()) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

/** Your chats with other players, newest first. */
export default async function Messages({ searchParams }: { searchParams: Promise<{ error?: string; to?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/me/messages");
  const chats = await listDmConversations(s.userId);
  return (
    <PublicShell>
      <LiveRefresh every={15_000} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-bold uppercase">Messages</h1>
        <div className="flex gap-2">
          {isDevStaff(s.userId) ? (
            <>
              <Link href="/me/mail" className="btn-ghost min-h-11 px-4">
                KOBA mail
              </Link>
              <Link href="/me/messages/reports" className="btn-ghost min-h-11 px-4">
                Reports
              </Link>
            </>
          ) : null}
          <Link href="/me/messages/settings" className="btn-ghost min-h-11 px-4" aria-label="Message settings">
            <Icon name="settings" size={20} />
          </Link>
        </div>
      </div>

      {q.error ? (
        <p role="alert" className="card mb-3 text-sm font-bold text-koba-gold">
          {q.error}
        </p>
      ) : null}

      <form action={openChatAction} className="card mb-4 flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <span className="text-soft">New message to</span>
          <input name="slug" defaultValue={q.to ?? ""} required placeholder="@their-page-name" autoComplete="off" className="field" />
        </label>
        <PendingButton className="btn-go min-h-11 px-5" pending="Opening…">
          Message
        </PendingButton>
        <p className="w-full text-xs text-muted">Use the @name from their KOBA page, or press Message on their page.</p>
      </form>

      {chats.length ? (
        <ul className="card divide-y divide-line p-0">
          {chats.map((c) => (
            <li key={c.id}>
              <Link href={`/me/messages/${c.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-white/5">
                <DmAvatar src={c.other.avatar} name={c.other.name} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`truncate font-display ${c.unread ? "font-bold text-white" : "text-soft"}`}>{c.other.name}</span>
                    <span className="shrink-0 text-xs text-muted">{when(c.lastAt)}</span>
                  </span>
                  <span className={`block truncate text-sm ${c.unread ? "font-bold text-white" : "text-muted"}`}>
                    {c.lastFromMe ? "You: " : ""}
                    {c.preview}
                  </span>
                </span>
                {c.unread ? <span className="size-2.5 shrink-0 rounded-full bg-koba-red" aria-label="Unread" /> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card text-sm text-soft">No messages yet. Open a player&apos;s KOBA page and press Message to start a chat.</p>
      )}
    </PublicShell>
  );
}
