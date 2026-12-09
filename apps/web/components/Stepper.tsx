"use client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/** A number with KOBA's own − and + buttons, in place of the browser's grey spinner arrows. */
export function Stepper({ value, min = 0, max = 99999, step = 1, onChange, label }: { value: number; min?: number; max?: number; step?: number; onChange: (n: number) => void; label: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const commit = (raw: string) => {
    const n = Number.parseInt(raw.replace(/[^\d-]/g, ""), 10);
    const next = Number.isFinite(n) ? clamp(n) : value;
    setText(String(next));
    if (next !== value) onChange(next);
  };
  const btn = "grid size-11 shrink-0 place-items-center rounded-full bg-[#141d40] text-white hover:bg-[#1c2858] disabled:opacity-40";
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <button type="button" className={btn} onClick={() => onChange(clamp(value - step))} disabled={value <= min} aria-label={`Less ${label.toLowerCase()}`}>
        <Icon name="minus" size={18} />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && commit((e.target as HTMLInputElement).value)}
        className="field min-w-0 flex-1 text-center font-display font-bold"
      />
      <button type="button" className={btn} onClick={() => onChange(clamp(value + step))} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}
