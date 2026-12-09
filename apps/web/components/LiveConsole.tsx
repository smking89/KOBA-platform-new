"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "./Icon";

type Line = { id: number; type: string; text: string; at: number };

/** What a console line is about. The dot colour marks the kind; text stays readable white/grey. */
const KINDS = [
  { id: "chat", label: "Chat", dot: "#4ea8ff" },
  { id: "kill", label: "Kill", dot: "#ff4a3d" },
  { id: "event", label: "Event", dot: "#ffc531" },
  { id: "join", label: "Join", dot: "#2fd16b" },
  { id: "leave", label: "Leave", dot: "#ff8a3d" },
  { id: "server", label: "Server", dot: "#b07cff" },
  { id: "zone", label: "Zone", dot: "#3ddbd9" },
  { id: "save", label: "Save", dot: "#9aa1b5" },
  { id: "command", label: "Commands", dot: "#ffffff" },
  { id: "other", label: "Other", dot: "#5d6788" },
] as const;
type Kind = (typeof KINDS)[number]["id"];
const DOT = Object.fromEntries(KINDS.map((k) => [k.id, k.dot])) as Record<
  Kind,
  string
>;

export function kindOf(l: Pick<Line, "type" | "text">): Kind {
  const t = l.text;
  if (l.type === "command" || l.type === "reply") return "command";
  if (l.type === "Chat" || /^\s*\[(CHAT|TEAM CHAT|TEAM)\]/i.test(t))
    return "chat";
  if (/was killed by|\bkilled\b|\bdied\b|suicide/i.test(t)) return "kill";
  if (/\[EVENT\]|event_|cargo|helicopter|airdrop|bradley|oil ?rig/i.test(t))
    return "event";
  if (/\bzone\b|zorp|\borp\b/i.test(t)) return "zone";
  if (/\bsaving\b|\bsaved\b|\bsave\b/i.test(t)) return "save";
  if (/\bjoined\b|\bconnected\b|has entered/i.test(t)) return "join";
  if (/disconnect|\bleft\b|has left/i.test(t)) return "leave";
  if (
    l.type === "Error" ||
    l.type === "Warning" ||
    /server|startup|shutdown|restart|wipe|loading/i.test(t)
  )
    return "server";
  return "other";
}

const HISTORY = "koba-console-history";

/**
 * The game server's console, live (new lines every 2 seconds; the bot listens over RCON and keeps 24 hours).
 * Kind chips to show or hide chat, kills, events and the rest, a text filter, pause, jump to the newest line, clear,
 * copy for bug reports, and a command box: Enter sends, Shift+Enter adds a line (one command per line),
 * Up and Down go through earlier commands.
 */
export function LiveConsole({
  serverId,
  run,
}: {
  serverId: string;
  run: (command: string) => Promise<{ ok: boolean; reply: string }>;
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const [paused, setPaused] = useState(false);
  const [live, setLive] = useState(false);
  // Empty = every kind. Tapping a chip shows just that kind; tap more to add them, or All to reset.
  const [pick, setPick] = useState<Set<Kind>>(new Set());
  const [filter, setFilter] = useState("");
  const [cmd, setCmd] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const last = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const history = useRef<string[]>([]);
  const pos = useRef(-1);

  useEffect(() => {
    try {
      history.current = JSON.parse(
        localStorage.getItem(HISTORY) ?? "[]",
      ) as string[];
    } catch {
      history.current = [];
    }
  }, []);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (!paused) {
        const r = await fetch(
          `/api/console/${serverId}?after=${last.current}`,
          { cache: "no-store" },
        ).catch(() => null);
        if (!stop) setLive(Boolean(r?.ok));
        const data = r?.ok ? ((await r.json()) as { lines: Line[] }) : null;
        if (data?.lines.length && !stop) {
          last.current = data.lines[data.lines.length - 1]!.id;
          setLines((old) => [...old, ...data.lines].slice(-3000));
        }
      }
      if (!stop) setTimeout(tick, 2000);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [serverId, paused]);

  const shown = useMemo(() => {
    const f = filter.toLowerCase();
    return lines.filter(
      (l) =>
        (!pick.size || pick.has(kindOf(l))) &&
        (!f || l.text.toLowerCase().includes(f)),
    );
  }, [lines, pick, filter]);

  useEffect(() => {
    if (atBottom && box.current)
      box.current.scrollTop = box.current.scrollHeight;
  }, [shown, atBottom]);

  const time = (t: number) =>
    new Date(t).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  const toBottom = () => {
    setAtBottom(true);
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  };

  async function send() {
    const cmds = cmd
      .split("\n")
      .map((c) => c.trim())
      .filter(Boolean);
    if (!cmds.length || busy) return;
    setBusy(true);
    for (const c of cmds) {
      history.current = [c, ...history.current.filter((h) => h !== c)].slice(
        0,
        50,
      );
      await run(c);
    }
    localStorage.setItem(HISTORY, JSON.stringify(history.current));
    pos.current = -1;
    setCmd("");
    setBusy(false);
    toBottom();
  }

  const tool = (
    icon: IconName,
    label: string,
    onClick: () => void,
    on = false,
  ) => (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={on}
      className="grid size-10 place-items-center rounded-xl text-white hover:bg-surface-2"
    >
      <Icon name={icon} size={22} active={on} />
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-line px-2.5 py-0.5 font-mono text-xs text-soft tabular-nums">
          {shown.length.toLocaleString("en-US")} lines
        </span>
        <span
          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold tracking-wide uppercase ${paused ? "border-koba-gold text-koba-gold" : live ? "border-koba-green text-koba-green" : "border-line text-muted"}`}
        >
          <span
            className={`size-2 rounded-full ${paused ? "bg-koba-gold" : live ? "animate-pulse bg-koba-green" : "bg-muted"}`}
          />
          {paused ? "Paused" : live ? "Live" : "Connecting"}
        </span>
        <span className="flex-1" />
        <span className="flex">
          {tool(
            paused ? "play" : "pause",
            paused ? "Resume" : "Pause",
            () => setPaused((p) => !p),
            paused,
          )}
          {tool("bottom", "Jump to newest", toBottom)}
          {tool(
            copied ? "check" : "copy",
            "Copy shown lines",
            () =>
              void navigator.clipboard
                .writeText(
                  shown
                    .map((l) => `${time(l.at)} [${kindOf(l)}] ${l.text}`)
                    .join("\n"),
                )
                .then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }),
          )}
          {tool("clear", "Clear the screen", () => setLines([]))}
        </span>
      </div>

      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Show these kinds of lines"
      >
        <button
          type="button"
          aria-pressed={!pick.size}
          onClick={() => setPick(new Set())}
          className={`flex min-h-9 items-center rounded-full px-3 text-[13px] font-bold text-white ${!pick.size ? "border-2 border-white bg-surface" : "border border-line"}`}
        >
          All
        </button>
        {KINDS.map((k) => {
          const on = pick.has(k.id);
          const count = lines.filter((l) => kindOf(l) === k.id).length;
          return (
            <button
              key={k.id}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setPick((o) => {
                  const n = new Set(o);
                  if (n.has(k.id)) n.delete(k.id);
                  else n.add(k.id);
                  return n;
                })
              }
              style={{ color: k.dot }}
              className={`flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold ${on ? "border-2 border-white bg-surface" : "border border-line"}`}
            >
              <span
                className="size-2.5 rounded-full"
                style={{ background: k.dot }}
              />
              {k.label}
              <span className="font-mono text-[11px] text-muted tabular-nums">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Search lines, e.g. a gamertag"
        aria-label="Search lines"
        className="field w-full"
      />

      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
        }}
        className="h-[58vh] overflow-y-auto rounded-2xl border border-line bg-[#03081a] p-3 font-mono text-[12.5px] leading-relaxed"
        role="log"
        aria-live="polite"
      >
        {shown.length ? (
          shown.map((l) => {
            const k = kindOf(l);
            return (
              <div
                key={l.id}
                className="flex gap-2 break-words whitespace-pre-wrap"
              >
                <span
                  className="mt-[7px] size-2 shrink-0 rounded-full"
                  style={{ background: DOT[k] }}
                  title={k}
                />
                <span className="min-w-0">
                  <span className="text-muted">{time(l.at)} </span>
                  <span
                    className={l.type === "command" ? "font-bold" : ""}
                    style={{ color: k === "other" ? "#d7dbe6" : DOT[k] }}
                  >
                    {l.text}
                  </span>
                </span>
              </div>
            );
          })
        ) : (
          <p className="grid h-full place-items-center text-center text-muted">
            {lines.length
              ? "No lines of that kind yet. Tap All to see everything."
              : "Waiting for console lines. Try a command below, like serverinfo."}
          </p>
        )}
      </div>

      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          value={cmd}
          rows={Math.min(5, cmd.split("\n").length)}
          onChange={(e) => setCmd(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            } else if (
              (e.key === "ArrowUp" || e.key === "ArrowDown") &&
              !cmd.includes("\n")
            ) {
              const h = history.current;
              if (!h.length) return;
              e.preventDefault();
              pos.current =
                e.key === "ArrowUp"
                  ? Math.min(h.length - 1, pos.current + 1)
                  : Math.max(-1, pos.current - 1);
              setCmd(pos.current < 0 ? "" : h[pos.current]!);
            }
          }}
          placeholder="Command, e.g. serverinfo"
          aria-label="Console command"
          autoComplete="off"
          spellCheck={false}
          className="field min-w-0 flex-1 resize-none font-mono"
        />
        <button
          disabled={busy}
          className="btn-primary px-5"
          aria-label="Send command"
        >
          {busy ? "Running..." : "Send"}
        </button>
      </form>
      <p className="text-xs text-muted">
        Enter sends. Shift+Enter starts a new line, one command per line. Up and
        Down bring back earlier commands. Commands run on your game server as
        the owner and go into the audit log.
      </p>
    </div>
  );
}
