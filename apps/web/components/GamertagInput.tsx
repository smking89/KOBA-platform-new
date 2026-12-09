"use client";
import { useId, useState } from "react";

export type GamertagHint = { gamertag: string; online: boolean };

/**
 * A gamertag box that suggests players KOBA has seen on the owner's servers (online first), so tricky console
 * gamertags aren't typed wrong. Styled suggestions, not the browser's grey datalist. Free typing still works.
 */
export function GamertagInput({ name, hints, required }: { name: string; hints: GamertagHint[]; required?: boolean }) {
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const id = useId();
  const q = value.trim().toLowerCase();
  const list = (q ? hints.filter((h) => h.gamertag.toLowerCase().includes(q) && h.gamertag.toLowerCase() !== q) : hints).slice(0, 6);
  return (
    <div className="relative">
      <input
        name={name}
        value={value}
        required={required}
        maxLength={32}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && list.length > 0}
        aria-controls={id}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="field w-full"
      />
      {open && list.length > 0 && (
        <ul id={id} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-line bg-[#0d1433] shadow-lg">
          {list.map((h) => (
            <li key={h.gamertag} role="option" aria-selected={false}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setValue(h.gamertag);
                  setOpen(false);
                }}
                className="flex min-h-10 w-full items-center justify-between gap-2 px-3 text-left text-sm text-white hover:bg-white/5"
              >
                <span className="truncate">{h.gamertag}</span>
                <span className={`text-xs ${h.online ? "text-koba-green" : "text-muted"}`}>{h.online ? "Online" : "Seen recently"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
