import Link from "next/link";
import { notFound } from "next/navigation";
import { DM_MAX_LENGTH, DM_REPORT_REASONS, UserError, klipyConfigured, readDmConversation } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { Icon } from "@/components/Icon";
import { DmAvatar } from "@/components/dm/Avatar";
import { Composer } from "@/components/dm/Composer";
import { LiveRefresh } from "@/components/dm/LiveRefresh";
import { ScrollToEnd } from "@/components/dm/ScrollToEnd";
import { blockFromChatAction, reportDmAction, unsendDmAction } from "@/lib/dm-actions";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Chat" };

const time = (d: Date) => d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** One chat: messages oldest to newest, the message box at the bottom. */
export default async function Chat({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; reported?: string; before?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const s = await requireSession(`/me/messages/${id}`);
  const before = q.before ? new Date(q.before) : undefined;
  const chat = await readDmConversation(s.userId, id, before && !Number.isNaN(before.getTime()) ? before : undefined).catch((e) => {
    if (e instanceof UserError) notFound();
    throw e;
  });
  const lastMine = [...chat.messages].reverse().find((m) => m.mine && !m.unsent);
  const seen = lastMine && chat.otherReadAt >= lastMine.at;

  return (
    <PublicShell active="/me/messages">
      {before ? null : <LiveRefresh every={5_000} />}
      <div className="mb-3 flex items-center gap-3">
        <Link href="/me/messages" className="btn-ghost min-h-11 px-3" aria-label="Back to messages">
          <Icon name="back" size={20} />
        </Link>
        <DmAvatar src={chat.other.avatar} name={chat.other.name} size={40} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-xl font-bold">{chat.other.name}</h1>
          {chat.other.slug ? (
            <Link href={`/p/${chat.other.slug}`} className="font-mono text-xs text-muted hover:text-white">
              @{chat.other.slug}
            </Link>
          ) : null}
        </div>
        <form action={blockFromChatAction.bind(null, chat.id, !chat.blockedByMe)}>
          <button className="btn-ghost min-h-11 px-3 text-sm">{chat.blockedByMe ? "Unblock" : "Block"}</button>
        </form>
      </div>

      {q.error ? (
        <p role="alert" className="card mb-3 text-sm font-bold text-koba-gold">
          {q.error}
        </p>
      ) : null}
      {q.reported ? (
        <p role="status" className="card mb-3 text-sm">
          Thanks. KOBA staff will look at it. You can also block this player.
        </p>
      ) : null}

      <section className="card mb-3 flex flex-col gap-2" aria-label="Messages">
        {chat.hasOlder ? (
          <Link href={`/me/messages/${chat.id}?${new URLSearchParams({ before: chat.messages[0]!.at.toISOString() })}`} className="self-center text-sm text-koba-gold">
            Show older messages
          </Link>
        ) : null}
        {before ? (
          <Link href={`/me/messages/${chat.id}`} className="self-center text-sm text-koba-gold">
            Back to newest
          </Link>
        ) : null}
        {chat.messages.length === 0 ? <p className="text-center text-sm text-muted">Say hi to {chat.other.name}.</p> : null}
        {chat.messages.map((m) => (
          <div key={m.id} className={`group flex max-w-[85%] flex-col ${m.mine ? "items-end self-end" : "items-start self-start"}`}>
            {m.unsent ? (
              <p className="rounded-2xl border border-line px-3 py-2 text-sm text-muted italic">Message unsent</p>
            ) : (
              <>
                {m.media ? (
                  <img
                    src={m.media.url}
                    alt={m.media.title || (m.media.kind === "sticker" ? "Sticker" : "GIF")}
                    width={m.media.width}
                    height={m.media.height}
                    loading="lazy"
                    className={`h-auto max-h-64 w-auto max-w-full rounded-2xl ${m.media.kind === "sticker" ? "max-h-36" : ""}`}
                  />
                ) : null}
                {m.body ? (
                  <p className={`mt-1 rounded-2xl px-3 py-2 text-[15px] whitespace-pre-wrap [overflow-wrap:anywhere] ${m.mine ? "bg-koba-red text-white" : "bg-white/10 text-white"}`}>{m.body}</p>
                ) : null}
              </>
            )}
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
              <time dateTime={m.at.toISOString()}>{time(m.at)}</time>
              {m.mine && !m.unsent ? (
                <form action={unsendDmAction.bind(null, chat.id, m.id)}>
                  <button className="text-[11px] underline-offset-2 hover:text-white hover:underline">Unsend</button>
                </form>
              ) : null}
              {!m.mine && !m.unsent ? (
                <details className="relative">
                  <summary className="cursor-pointer list-none hover:text-white">Report</summary>
                  <form action={reportDmAction.bind(null, chat.id, m.id)} className="card absolute z-10 mt-1 flex w-64 flex-col gap-2 text-sm">
                    <span className="text-soft">Why are you reporting this?</span>
                    <select name="reason" className="field" defaultValue={DM_REPORT_REASONS[0]}>
                      {DM_REPORT_REASONS.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                    <button className="btn-primary min-h-10">Report to KOBA</button>
                  </form>
                </details>
              ) : null}
            </div>
          </div>
        ))}
        {seen ? <p className="self-end text-[11px] text-muted">Seen</p> : null}
        {before ? null : <ScrollToEnd last={chat.messages.at(-1)?.id ?? ""} />}
      </section>

      {chat.canSend ? (
        <Composer conversationId={chat.id} maxLength={DM_MAX_LENGTH} gifs={klipyConfigured()} />
      ) : (
        <p className="card text-sm text-soft">{chat.blockedByMe ? "You blocked this player. Unblock them to send messages." : "You can't send messages to this player."}</p>
      )}
    </PublicShell>
  );
}
