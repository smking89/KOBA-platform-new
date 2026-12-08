"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

type Line = { id: number; type: string; text: string; at: number };
const COLOR: Record<string, string> = { Error: "text-koba-red", Warning: "text-koba-gold", command: "text-white font-bold", reply: "text-[#9fd3ff]", Chat: "text-koba-green" };

/**
 * The game server's console, live: new lines every 2 seconds (the bot listens over RCON and keeps 24 hours),
 * a filter, pause, copy-all for pasting into a bug report, and a command box.
 */
export function LiveConsole({ serverId, run }: { serverId: string; run: (command: string) => Promise<{ ok: boolean; reply: string }> }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState("");
  const [cmd, setCmd] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const last = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (!paused) {
        const r = await fetch(`/api/console/${serverId}?after=${last.current}`, { cache: "no-store" }).catch(() => null);
        const data = r?.ok ? ((await r.json()) as { lines: Line[] }) : null;
        if (data?.lines.length && !stop) {
          last.current = data.lines[data.lines.length - 1]!.id;
          setLines((old) => [...old, ...data.lines].slice(-2000));
        }
      }
      if (!stop) setTimeout(tick, 2000);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [serverId, paused]);

  useEffect(() => {
    if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);

  const shown = filter ? lines.filter((l) => l.text.toLowerCase().includes(filter.toLowerCase())) : lines;
  const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter, e.g. killed or [EVENT" aria-label="Filter lines" className="field min-w-0 flex-1" />
        <button type="button" onClick={() => setPaused((p) => !p)} className="btn-ghost px-4">
          {paused ? "Resume" : "Pause"}
        </button>
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(shown.map((l) => `${time(l.at)} [${l.type}] ${l.text}`).join("\n")).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
          className="btn-ghost px-4"
        >
          <Icon name={copied ? "check" : "copy"} size={18} /> {copied ? "Copied" : "Copy all"}
        </button>
      </div>
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="h-[60vh] overflow-y-auto rounded-2xl border border-line bg-[#03081a] p-3 font-mono text-[12.5px] leading-relaxed"
        role="log"
        aria-live="polite"
      >
        {shown.length ? (
          shown.map((l) => (
            <div key={l.id} className="break-words whitespace-pre-wrap">
              <span className="text-muted">{time(l.at)} </span>
              <span className={COLOR[l.type] ?? "text-soft"}>{l.text}</span>
            </div>
          ))
        ) : (
          <p className="text-muted">Waiting for console lines. They start once the bot is connected to this server. Try a command below, like serverinfo.</p>
        )}
      </div>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!cmd.trim() || busy) return;
          setBusy(true);
          await run(cmd);
          setCmd("");
          setBusy(false);
        }}
      >
        <input value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="Console command, e.g. serverinfo" aria-label="Console command" autoComplete="off" className="field min-w-0 flex-1 font-mono" />
        <button disabled={busy} className="btn-primary px-5">
          {busy ? "Running..." : "Run"}
        </button>
      </form>
      <p className="text-xs text-muted">Commands run straight on your game server as the owner. Every command is written to the audit log.</p>
    </div>
  );
}
