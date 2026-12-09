"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { KlipyItem } from "@kobabot/core";
import { sendDmAction } from "@/lib/dm-actions";

type Kind = "gif" | "sticker";

/** The message box: text, or a GIF/sticker from KLIPY. Enter sends, Shift+Enter is a new line. */
export function Composer({ conversationId, maxLength, gifs }: { conversationId: string; maxLength: number; gifs: boolean }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [busy, start] = useTransition();

  const send = (input: { body?: string; media?: unknown }) =>
    start(async () => {
      setError(null);
      const r = await sendDmAction(conversationId, input);
      if (!r.ok) return setError(r.error);
      if (input.body !== undefined) setText("");
      setPicker(false);
      router.refresh();
    });

  return (
    <div className="sticky bottom-[calc(74px+env(safe-area-inset-bottom))] z-20 md:bottom-3">
      {picker && gifs ? <GifPicker onPick={(item) => send({ media: { kind: item.kind, slug: item.slug, url: item.url, width: item.width, height: item.height, title: item.title } })} disabled={busy} /> : null}
      {error ? (
        <p role="alert" className="mb-2 text-sm font-bold text-koba-gold">
          {error}
        </p>
      ) : null}
      <form
        className="card flex items-end gap-2 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send({ body: text });
        }}
      >
        {gifs ? (
          <button type="button" onClick={() => setPicker((v) => !v)} aria-expanded={picker} className={`btn-ghost min-h-11 px-3 font-display text-sm font-bold ${picker ? "text-koba-red" : ""}`}>
            GIF
          </button>
        ) : null}
        <label className="sr-only" htmlFor="dm-text">
          Message
        </label>
        <textarea
          id="dm-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (text.trim() && !busy) send({ body: text });
            }
          }}
          maxLength={maxLength}
          rows={1}
          placeholder="Message"
          className="field max-h-40 min-h-11 flex-1 resize-none py-2.5"
        />
        <button className="btn-go min-h-11 px-5" disabled={busy || !text.trim()} aria-busy={busy}>
          {busy ? "…" : "Send"}
        </button>
      </form>
    </div>
  );
}

/** Search KLIPY for GIFs or stickers; trending when the box is empty. */
function GifPicker({ onPick, disabled }: { onPick: (item: KlipyItem) => void; disabled: boolean }) {
  const [kind, setKind] = useState<Kind>("gif");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<KlipyItem[]>([]);
  const [state, setState] = useState<"loading" | "ready" | string>("loading");
  const seq = useRef(0);

  useEffect(() => {
    const n = ++seq.current;
    setState("loading");
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/klipy?${new URLSearchParams({ kind, q })}`);
        const json = await res.json();
        if (n !== seq.current) return;
        if (!res.ok) return setState(json.error ?? "GIFs didn't load.");
        setItems(json.items ?? []);
        setState("ready");
      } catch {
        if (n === seq.current) setState("GIFs didn't load. Try again.");
      }
    }, q ? 350 : 0);
    return () => clearTimeout(t);
  }, [kind, q]);

  return (
    <div className="card mb-2 p-2">
      <div className="mb-2 flex gap-2">
        {(["gif", "sticker"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k} className={`btn-ghost min-h-10 px-3 text-sm ${kind === k ? "text-koba-red" : ""}`}>
            {k === "gif" ? "GIFs" : "Stickers"}
          </button>
        ))}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${kind === "gif" ? "GIFs" : "stickers"}`} aria-label="Search" className="field min-w-0 flex-1 text-sm" />
      </div>
      <div className="grid max-h-72 grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-4">
        {state === "ready" && items.length === 0 ? <p className="col-span-full p-3 text-center text-sm text-muted">Nothing found.</p> : null}
        {state !== "ready" && state !== "loading" ? <p className="col-span-full p-3 text-center text-sm text-koba-gold">{state}</p> : null}
        {items.map((it) => (
          <button key={`${it.kind}:${it.slug}`} type="button" disabled={disabled} onClick={() => onPick(it)} className="overflow-hidden rounded-lg bg-white/5 hover:ring-2 hover:ring-koba-red">
            <img src={it.preview} alt={it.title || (it.kind === "gif" ? "GIF" : "Sticker")} loading="lazy" className="aspect-square h-full w-full object-cover" />
          </button>
        ))}
      </div>
      <p className="mt-2 text-right text-[11px] tracking-wide text-muted uppercase">Powered by KLIPY</p>
    </div>
  );
}
