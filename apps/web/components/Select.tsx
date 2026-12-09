"use client";
import { Children, isValidElement, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

type Opt = { value: string; label: string; disabled?: boolean };
type ChangeEvent = { target: { value: string; name?: string } };

const ROW = 40; // px per row
const VISIBLE = 5; // rows shown in the wheel
const SOUND_KEY = "koba.sound";

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

/** Reads <option> children (also inside fragments and arrays), so pages can swap <select> for <Select> as is. */
function readOptions(children: ReactNode): Opt[] {
  const out: Opt[] = [];
  const walk = (n: ReactNode) =>
    Children.forEach(n, (c) => {
      if (!isValidElement<{ value?: unknown; children?: ReactNode; disabled?: boolean }>(c)) return;
      if (c.type === "option") out.push({ value: String(c.props.value ?? textOf(c.props.children)), label: textOf(c.props.children), disabled: c.props.disabled });
      else walk(c.props.children);
    });
  walk(children);
  return out;
}

// The wheel's click: koba's "plop" (Freesound 447910 by breviceps, CC0), played through Web Audio so fast scrolls
// can overlap. Quiet, a light buzz on phones that support it, and off when the person mutes it.
const TICK_URL = "/sounds/wheel-tick.mp3";
let audio: AudioContext | null = null;
let buffer: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
function loadTick() {
  if (buffer || loading || !audio) return;
  const ctx = audio;
  loading = fetch(TICK_URL)
    .then((r) => r.arrayBuffer())
    .then((b) => ctx.decodeAudioData(b))
    .then((b) => {
      buffer = b;
    })
    .catch(() => undefined);
}
function tick() {
  try {
    if (typeof window === "undefined" || localStorage.getItem(SOUND_KEY) === "off") return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === "suspended") void audio.resume();
    loadTick();
    navigator.vibrate?.(4);
    if (!buffer) return;
    const src = audio.createBufferSource();
    const gain = audio.createGain();
    src.buffer = buffer;
    gain.gain.value = 0.35;
    src.connect(gain).connect(audio.destination);
    src.start();
  } catch {
    // sound is a nicety; never break the picker
  }
}

/**
 * KOBA's dropdown: a button that opens a scroll wheel (centred highlighted row, rows fading above and below, snap
 * scrolling, a soft click as each row passes). Takes <option> children like <select>, works in forms (name), and
 * by keyboard: arrows move, Home/End jump, Enter or Escape close.
 */
export function Select({
  children,
  name,
  value,
  defaultValue,
  onChange,
  disabled,
  className = "",
  "aria-label": ariaLabel,
  id,
}: {
  children: ReactNode;
  name?: string;
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: ChangeEvent) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  id?: string;
}) {
  const options = readOptions(children);
  const [own, setOwn] = useState(String(defaultValue ?? options[0]?.value ?? ""));
  const current = value !== undefined ? String(value) : own;
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [top, setTop] = useState(0);
  const wheel = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const lastRow = useRef(-1);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();
  const index = Math.max(0, options.findIndex((o) => o.value === current));
  const label = options[index]?.label ?? "";
  // Layout classes (width, margins) go on the wrapper; the rest style the button like a field.
  const parts = className.split(/\s+/).filter(Boolean);
  const isLayout = (c: string) => /^(?:[a-z]+:)?(?:w-|flex-1|mt-|min-w-|max-w-|col-|basis-)/.test(c);
  const layout = parts.filter(isLayout).join(" ");
  const look = parts.filter((c) => c !== "field" && !isLayout(c)).join(" ");

  const pick = useCallback(
    (i: number) => {
      const o = options[Math.min(options.length - 1, Math.max(0, i))];
      if (!o || o.disabled || o.value === current) return;
      if (value === undefined) setOwn(o.value);
      onChange?.({ target: { value: o.value, name } });
    },
    [options, current, value, onChange, name],
  );

  // Open: jump the wheel to the chosen row.
  useEffect(() => {
    if (!open) return;
    setMuted(localStorage.getItem(SOUND_KEY) === "off");
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx && localStorage.getItem(SOUND_KEY) !== "off") {
        audio ??= new Ctx();
        loadTick();
      }
    } catch {
      // no sound support
    }
    const w = wheel.current;
    if (w) {
      w.scrollTop = index * ROW;
      setTop(index * ROW);
      lastRow.current = index;
      w.focus({ preventScroll: true });
    }
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onScroll = () => {
    const w = wheel.current;
    if (!w) return;
    setTop(w.scrollTop);
    const row = Math.round(w.scrollTop / ROW);
    if (row !== lastRow.current) {
      lastRow.current = row;
      tick();
    }
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => pick(row), 120);
  };
  const scrollToRow = (i: number) => wheel.current?.scrollTo({ top: Math.min(options.length - 1, Math.max(0, i)) * ROW, behavior: "smooth" });
  const onKey = (e: React.KeyboardEvent) => {
    const row = Math.round((wheel.current?.scrollTop ?? 0) / ROW);
    if (e.key === "ArrowDown") scrollToRow(row + 1);
    else if (e.key === "ArrowUp") scrollToRow(row - 1);
    else if (e.key === "Home") scrollToRow(0);
    else if (e.key === "End") scrollToRow(options.length - 1);
    else if (e.key === "Enter" || e.key === "Escape" || e.key === "Tab") {
      if (e.key !== "Tab") e.preventDefault();
      pick(row);
      setOpen(false);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <div ref={box} className={`relative ${layout}`}>
      {name ? <input type="hidden" name={name} value={current} /> : null}
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`field flex w-full items-center justify-between gap-2 text-left disabled:opacity-50 ${look}`}
      >
        <span className="truncate">{label || " "}</span>
        <Icon name="down" size={16} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        // preventDefault: inside a <label>, a click here would otherwise also "click" the button and close the wheel.
        <div onClick={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-40 mt-1 min-w-56 overflow-hidden rounded-2xl border border-line bg-[#0b1230] shadow-2xl">
          <div className="relative" style={{ height: ROW * VISIBLE }}>
            {/* The highlighted centre row. */}
            <div className="pointer-events-none absolute inset-x-2 rounded-xl border border-white/25 bg-white/10" style={{ top: ROW * 2, height: ROW }} />
            <div
              ref={wheel}
              id={listId}
              role="listbox"
              tabIndex={0}
              aria-label={ariaLabel ?? "Choose"}
              aria-activedescendant={`${listId}-${index}`}
              onScroll={onScroll}
              onKeyDown={onKey}
              className="h-full snap-y snap-mandatory overflow-y-auto outline-none [perspective:400px]"
              style={{
                paddingBlock: ROW * 2,
                maskImage: "linear-gradient(to bottom, transparent, black 30%, black 70%, transparent)",
                WebkitMaskImage: "linear-gradient(to bottom, transparent, black 30%, black 70%, transparent)",
              }}
            >
              {options.map((o, i) => {
                const d = Math.max(-3, Math.min(3, (i * ROW - top) / ROW));
                return (
                  <div
                    key={`${o.value}-${i}`}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={o.value === current}
                    aria-disabled={o.disabled}
                    onClick={() => (i === Math.round(top / ROW) ? setOpen(false) : scrollToRow(i))}
                    className={`flex snap-center items-center justify-center truncate px-4 text-center ${o.disabled ? "text-muted" : "text-white"} ${Math.abs(d) < 0.5 ? "font-bold" : ""}`}
                    style={{ height: ROW, opacity: 1 - Math.abs(d) * 0.28, transform: `rotateX(${-d * 16}deg) scale(${1 - Math.abs(d) * 0.06})` }}
                  >
                    {o.label}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-line px-2">
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                localStorage.setItem(SOUND_KEY, next ? "off" : "on");
              }}
              aria-pressed={!muted}
              aria-label={muted ? "Turn click sound on" : "Turn click sound off"}
              className="inline-flex min-h-10 items-center gap-1.5 px-2 text-xs text-soft"
            >
              <Icon name={muted ? "mute" : "voice"} size={16} /> {muted ? "Sound off" : "Sound on"}
            </button>
            <button
              type="button"
              onClick={() => {
                pick(Math.round((wheel.current?.scrollTop ?? 0) / ROW));
                setOpen(false);
              }}
              className="min-h-10 px-3 text-sm font-bold text-white"
            >
              Done
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
