"use client";
import { useRef, useState } from "react";

type Pt = [number, number];

/**
 * One metric over time: the latest value large, a 2px line with a soft area, the min and max on the left,
 * start and end times below, and a crosshair with the exact value and time under the finger or mouse.
 */
export function MetricChart({
  title,
  unit = "",
  points,
  digits = 0,
  color = "#ff5a4f",
  empty,
}: {
  title: string;
  unit?: string;
  points: Pt[];
  digits?: number;
  color?: string;
  empty: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const W = 600;
  const H = 180;
  const fmt = (v: number) =>
    `${v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })}${unit}`;
  const when = (t: number) =>
    new Date(t).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  const latest = points.at(-1);

  let body = (
    <p className="grid h-[180px] place-items-center text-center text-sm text-muted">
      {empty}
    </p>
  );
  if (points.length) {
    const t0 = points[0]![0];
    const t1 = Math.max(points.at(-1)![0], t0 + 1);
    let lo = Math.min(...points.map((p) => p[1]));
    let hi = Math.max(...points.map((p) => p[1]));
    if (hi === lo) {
      hi += 1;
      lo = Math.max(0, lo - 1);
    }
    const pad = (hi - lo) * 0.1;
    hi += pad;
    lo = Math.max(0, lo - pad);
    const x = (t: number) => ((t - t0) / (t1 - t0)) * W;
    const y = (v: number) => H - 8 - ((v - lo) / (hi - lo)) * (H - 16);
    const line = points
      .map(
        (p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`,
      )
      .join("");
    const h = hover === null ? null : points[hover]!;
    const pick = (clientX: number) => {
      const r = svg.current?.getBoundingClientRect();
      if (!r) return;
      const t = t0 + ((clientX - r.left) / r.width) * (t1 - t0);
      let best = 0;
      for (let i = 1; i < points.length; i++)
        if (Math.abs(points[i]![0] - t) < Math.abs(points[best]![0] - t))
          best = i;
      setHover(best);
    };
    body = (
      <div className="relative">
        <div className="flex">
          <div className="flex w-14 shrink-0 flex-col justify-between py-1 pr-2 text-right font-mono text-[10.5px] text-muted tabular-nums">
            <span>{fmt(hi)}</span>
            <span>{fmt(lo)}</span>
          </div>
          <div className="relative min-w-0 flex-1">
            <svg
              ref={svg}
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="h-[180px] w-full touch-none"
              onPointerMove={(e) => pick(e.clientX)}
              onPointerDown={(e) => pick(e.clientX)}
              onPointerLeave={() => setHover(null)}
              role="img"
              aria-label={`${title}: ${points.length} readings, latest ${latest ? fmt(latest[1]) : "none"}`}
            >
              {[0.25, 0.5, 0.75].map((f) => (
                <line
                  key={f}
                  x1={0}
                  x2={W}
                  y1={8 + f * (H - 16)}
                  y2={8 + f * (H - 16)}
                  stroke="#25336b"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <path
                d={`${line}L${x(points.at(-1)![0])},${H}L${x(t0)},${H}Z`}
                fill={color}
                opacity={0.12}
              />
              <path
                d={line}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {points.length === 1 ? (
                <circle
                  cx={x(points[0]![0])}
                  cy={y(points[0]![1])}
                  r={4}
                  fill={color}
                />
              ) : null}
              {h ? (
                <line
                  x1={x(h[0])}
                  x2={x(h[0])}
                  y1={0}
                  y2={H}
                  stroke="#d7dbe6"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
            </svg>
            {h ? (
              <div
                className="pointer-events-none absolute top-0 rounded-lg border border-line bg-koba-black px-2.5 py-1.5 text-xs shadow-lg"
                style={{
                  left: `${(x(h[0]) / W) * 100}%`,
                  transform:
                    x(h[0]) > W / 2 ? "translateX(-105%)" : "translateX(5%)",
                }}
              >
                <p className="font-bold text-white tabular-nums">{fmt(h[1])}</p>
                <p className="text-muted">{when(h[0])}</p>
              </div>
            ) : null}
          </div>
        </div>
        <div className="mt-1 flex justify-between pl-14 font-mono text-[10.5px] text-muted">
          <span>{when(t0)}</span>
          <span>{when(points.at(-1)![0])}</span>
        </div>
      </div>
    );
  }
  return (
    <section className="rounded-[22px] border border-line bg-surface p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[13px] font-bold tracking-[0.12em] text-muted uppercase">
          {title}
        </h2>
        {latest ? (
          <span className="font-display text-2xl font-bold text-white tabular-nums">
            {fmt(latest[1])}
          </span>
        ) : null}
      </div>
      {body}
    </section>
  );
}
