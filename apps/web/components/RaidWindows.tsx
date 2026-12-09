"use client";
import { useState } from "react";
import { Icon } from "./Icon";
import { Select } from "@/components/Select";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ZONES = ["UTC", "Europe/London", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Australia/Sydney", "Asia/Tokyo"];

/** Weekly raid windows: raiding is open inside them, bases are protected outside. */
export function RaidWindows({ initial, timeZone }: { initial: { day: number; start: string; end: string }[]; timeZone: string }) {
  const [rows, setRows] = useState(initial);
  const [tz, setTz] = useState(timeZone);
  const zones = ZONES.includes(tz) ? ZONES : [tz, ...ZONES];
  const set = (i: number, patch: Partial<(typeof rows)[number]>) => setRows((r) => r.map((w, n) => (n === i ? { ...w, ...patch } : w)));
  return (
    <div className="space-y-3">
      <input type="hidden" name="windows" value={JSON.stringify(rows)} />
      <input type="hidden" name="timeZone" value={tz} />
      <p className="text-sm font-semibold">Raid windows</p>
      {rows.length === 0 ? <p className="text-sm text-muted">None: bases are protected all the time while ZORP is on.</p> : null}
      {rows.map((w, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
          <Select value={w.day} onChange={(e) => set(i, { day: Number(e.target.value) })} aria-label="Day" className="field">
            {DAYS.map((d, n) => (
              <option key={d} value={n}>
                {d}
              </option>
            ))}
          </Select>
          <input type="time" value={w.start} onChange={(e) => set(i, { start: e.target.value })} aria-label="Opens" className="field w-28" />
          <input type="time" value={w.end} onChange={(e) => set(i, { end: e.target.value })} aria-label="Closes" className="field w-28" />
          <button type="button" onClick={() => setRows(rows.filter((_, n) => n !== i))} className="grid size-11 place-items-center text-muted hover:text-white" aria-label="Remove window">
            <Icon name="trash" size={18} />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {rows.length < 21 ? (
          <button type="button" onClick={() => setRows([...rows, { day: 6, start: "18:00", end: "22:00" }])} className="btn-ghost min-h-10 text-sm">
            <Icon name="plus" size={16} /> Add window
          </button>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          Time zone
          <Select value={tz} onChange={(e) => setTz(e.target.value)} className="field">
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </Select>
        </label>
      </div>
    </div>
  );
}
