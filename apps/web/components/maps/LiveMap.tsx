"use client";
import { useEffect, useState } from "react";

export interface MapPin {
  label: string;
  x: number;
  z: number;
}

export interface MapEvent {
  id: string;
  source: "native" | "custom";
  title: string;
  note: string | null;
  x: number | null;
  z: number | null;
  grid: string | null;
  color: string;
  startsAt: string;
  endsAt: string | null;
  live: boolean;
}

interface Props {
  src: string;
  width: number;
  height: number;
  worldSize: number;
  border: number;
  monuments: MapPin[];
  events: MapEvent[];
  /** Refresh monuments and events from this URL every 30 seconds. */
  pollUrl?: string;
  /** Tap the map to place a marker; fills the form's hidden x and z inputs. */
  placing?: boolean;
  alt: string;
}

function untilText(iso: string, now: number) {
  const mins = Math.max(0, Math.round((new Date(iso).getTime() - now) / 60_000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h} h${mins % 60 ? ` ${mins % 60} min` : ""}`;
}

/** A server's real map with monument pins and live event markers. */
export function LiveMap({ src, width, height, worldSize, border, monuments: m0, events: e0, pollUrl, placing, alt }: Props) {
  const [monuments, setMonuments] = useState(m0);
  const [events, setEvents] = useState(e0);
  const [labels, setLabels] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [spot, setSpot] = useState<{ x: number; z: number } | null>(null);
  const inner = 1 - 2 * border;
  const toMap = (x: number, z: number) => ({ u: (border + ((x + worldSize / 2) / worldSize) * inner) * 1000, v: (border + ((worldSize / 2 - z) / worldSize) * inner) * 1000 });

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    if (!pollUrl) return () => clearInterval(tick);
    const poll = setInterval(() => {
      if (document.hidden) return;
      fetch(pollUrl)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { monuments: MapPin[]; events: MapEvent[] } | null) => {
          if (!d) return;
          setMonuments(d.monuments);
          setEvents(d.events);
        })
        .catch(() => {});
    }, 30_000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [pollUrl]);

  const shown = events.filter((e) => !e.endsAt || new Date(e.endsAt).getTime() > now);
  const live = shown.filter((e) => new Date(e.startsAt).getTime() <= now);
  const soon = shown.filter((e) => new Date(e.startsAt).getTime() > now);

  const place = (ev: React.MouseEvent<SVGSVGElement>) => {
    if (!placing) return;
    const r = ev.currentTarget.getBoundingClientRect();
    const u = (ev.clientX - r.left) / r.width;
    const v = (ev.clientY - r.top) / r.height;
    const x = ((u - border) / inner) * worldSize - worldSize / 2;
    const z = worldSize / 2 - ((v - border) / inner) * worldSize;
    if (Math.abs(x) > worldSize / 2 || Math.abs(z) > worldSize / 2) return;
    setSpot({ x: Math.round(x), z: Math.round(z) });
  };

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-line">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} width={width} height={height} className="block h-auto w-full" />
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" onClick={place} className={`absolute inset-0 size-full ${placing ? "cursor-crosshair" : ""}`} role="img" aria-label={`${monuments.length} monuments and ${live.length} live events`}>
          {monuments.map((m, i) => {
            const { u, v } = toMap(m.x, m.z);
            return (
              <g key={`m${i}`}>
                <rect x={u - 6} y={v - 6} width={12} height={12} transform={`rotate(45 ${u} ${v})`} fill="#fff" stroke="#050d22" strokeWidth={3} />
                {labels && (
                  <text x={u} y={v - 13} textAnchor="middle" fontSize={22} fontWeight={700} fill="#fff" stroke="#050d22" strokeWidth={5} paintOrder="stroke" style={{ fontFamily: "inherit" }}>
                    {m.label}
                  </text>
                )}
              </g>
            );
          })}
          {shown.map((e) => {
            if (e.x == null || e.z == null) return null;
            const { u, v } = toMap(e.x, e.z);
            const on = new Date(e.startsAt).getTime() <= now;
            return (
              <g key={e.id}>
                {on && (
                  <circle cx={u} cy={v} r={16} fill="none" stroke={e.color} strokeWidth={4}>
                    <animate attributeName="r" from="16" to="40" dur="1.6s" repeatCount="indefinite" />
                    <animate attributeName="opacity" from="0.9" to="0" dur="1.6s" repeatCount="indefinite" />
                  </circle>
                )}
                <circle cx={u} cy={v} r={14} fill={on ? e.color : "#050d22"} stroke={on ? "#050d22" : e.color} strokeWidth={4} />
                <text x={u} y={v + 40} textAnchor="middle" fontSize={24} fontWeight={800} fill={e.color} stroke="#050d22" strokeWidth={6} paintOrder="stroke">
                  {e.title}
                </text>
              </g>
            );
          })}
          {spot && (
            <g>
              {(() => {
                const { u, v } = toMap(spot.x, spot.z);
                return (
                  <>
                    <circle cx={u} cy={v} r={18} fill="none" stroke="#ffc531" strokeWidth={5} />
                    <path d={`M${u - 28} ${v}h56M${u} ${v - 28}v56`} stroke="#ffc531" strokeWidth={4} />
                  </>
                );
              })()}
            </g>
          )}
        </svg>
      </div>
      {placing && (
        <>
          <input type="hidden" name="x" value={spot?.x ?? ""} />
          <input type="hidden" name="z" value={spot?.z ?? ""} />
          <p className="text-sm text-soft">{spot ? "Marker placed. Tap again to move it." : "Tap the map to place the event marker, or leave it off the map."}</p>
        </>
      )}
      {!placing && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="inline-flex min-h-10 items-center gap-2">
            <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} className="size-4 accent-[#22c55e]" /> Monument names
          </label>
          {!monuments.length && <span className="text-muted">Monuments show once KOBA has read them from the server.</span>}
        </div>
      )}
      {!placing && (
        <ul className="divide-y divide-white/8 rounded-2xl border border-line">
          {live.length + soon.length === 0 && <li className="p-3 text-sm text-soft">No events right now. Cargo, heli, Chinook, airdrops, oil rig crates and the server&apos;s own events show here as they happen.</li>}
          {[...live, ...soon].map((e) => {
            const on = new Date(e.startsAt).getTime() <= now;
            return (
              <li key={e.id} className="flex items-center gap-3 p-3">
                <span className="size-3 shrink-0 rounded-full" style={{ background: e.color }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-white">{e.title}</span>
                  <span className="block text-xs text-soft">
                    {e.grid ? `${e.grid} · ` : ""}
                    {on ? (e.endsAt ? `ends in about ${untilText(e.endsAt, now)}` : "live now") : `starts in ${untilText(e.startsAt, now)}`}
                    {e.note ? ` · ${e.note}` : ""}
                  </span>
                </span>
                <span className={`shrink-0 text-xs font-bold uppercase ${on ? "text-koba-green" : "text-muted"}`}>{on ? "Live" : "Soon"}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
