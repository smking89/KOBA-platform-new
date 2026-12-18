// The Astro free-spin wheel in KOBA colours (navy wedges, red rim, gold pointer): the same eight pockets and odds
// as the KOBA app and Rivals, from the central account. `turn` is in degrees and animates with a CSS transition.
import { PrizeArt, type PrizeIconName, at } from "./icons";

export type Pocket = { label: string; chance: number; icon: PrizeIconName };

function wedge(cx: number, cy: number, rad: number, from: number, to: number) {
  const [x0, y0] = at(cx, cy, rad, from);
  const [x1, y1] = at(cx, cy, rad, to);
  return `M${cx} ${cy} L${x0} ${y0} A${rad} ${rad} 0 0 1 ${x1} ${y1} Z`;
}

/** Degrees to turn so pocket `index` ends under the pointer, after `laps` full turns from `from`. */
export function landingTurn(from: number, index: number, count: number, laps = 5) {
  const step = 360 / Math.max(1, count);
  const target = (360 - ((index * step) % 360)) % 360;
  const base = from - (from % 360);
  return base + laps * 360 + target;
}

export function Wheel({ pockets, turn, spinMs }: { pockets: Pocket[]; turn: number; spinMs: number }) {
  const S = 300;
  const r = S / 2;
  const step = 360 / Math.max(1, pockets.length);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[340px]">
      <div aria-hidden className="absolute -inset-[20%] rounded-full" style={{ background: "radial-gradient(circle, rgba(248,8,1,0.32), rgba(29,58,158,0.18) 55%, rgba(5,13,34,0) 70%)" }} />
      <svg viewBox={`0 0 ${S} ${S}`} className="absolute inset-0 h-full w-full" aria-hidden>
        <circle cx={r} cy={r} r={r} fill="#050d22" />
        <circle cx={r} cy={r} r={r - 2} fill="none" stroke="#f80801" strokeWidth="5" />
        <circle cx={r} cy={r} r={r - 9} fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth="3.6" />
      </svg>
      <svg
        viewBox={`0 0 ${S} ${S}`}
        className="absolute inset-0 h-full w-full"
        style={{ transform: `rotate(${turn}deg)`, transition: `transform ${spinMs}ms cubic-bezier(0.215, 0.61, 0.355, 1)` }}
        role="img"
        aria-label={`Prize wheel: ${pockets.map((p) => p.label).join(", ")}`}
      >
        <defs>
          <linearGradient id="astro-wA" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1d3a9e" />
            <stop offset="1" stopColor="#13235f" />
          </linearGradient>
          <linearGradient id="astro-wB" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#111a3d" />
            <stop offset="1" stopColor="#0a0f26" />
          </linearGradient>
        </defs>
        {pockets.map((_, i) => (
          <path key={i} d={wedge(r, r, r - 6, i * step - step / 2, i * step + step / 2)} fill={i % 2 ? "url(#astro-wB)" : "url(#astro-wA)"} stroke="#fff" strokeOpacity={0.18} />
        ))}
        {pockets.map((p, i) => {
          // Upright at rest, like the KOBA app's wheel.
          const [x, y] = at(r, r, r * 0.64, i * step);
          return (
            <g key={`l${i}`}>
              <g transform={`translate(${x - 16} ${y - 26}) scale(1.35)`}>
                <PrizeArt name={p.icon} />
              </g>
              <text x={x} y={y + 22} textAnchor="middle" fill="#fff" fontSize="11.5" fontWeight="700" style={{ fontFamily: "var(--font-display)", paintOrder: "stroke", stroke: "rgba(0,0,30,0.8)", strokeWidth: 2 }}>
                {({ "Profile boost": "Boost", "Streak shield": "Shield", "Card look": "Look" } as Record<string, string>)[p.label] ?? p.label}
              </text>
            </g>
          );
        })}
        <circle cx={r} cy={r} r={r * 0.26} fill="#050d22" stroke="#fff" strokeOpacity={0.25} strokeWidth="2" />
      </svg>
      <svg viewBox="0 0 44 32" className="absolute top-[-5%] left-[40%] w-[20%]" aria-hidden>
        <path d="M22 30 3 4h38Z" fill="#ffc531" stroke="#8a5a00" strokeWidth="2" strokeLinejoin="round" />
        <path d="M22 22 12 8h20Z" fill="#fff4cc" opacity="0.6" />
      </svg>
      <svg viewBox="0 0 44 44" className="absolute top-[40%] left-[40%] w-[20%]" aria-hidden>
        <circle cx="22" cy="22" r="21" fill="#8f0600" />
        <circle cx="22" cy="22" r="17" fill="#f80801" />
        <circle cx="22" cy="22" r="6" fill="#fff" />
      </svg>
    </div>
  );
}
