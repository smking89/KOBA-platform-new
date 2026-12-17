"use client";
import { useMemo } from "react";
import { type QrGameStyle, qrMatrix, qrPromoLines } from "@kobabot/core/qr";

/**
 * Roughly how the code looks in game chat: one colour on the game picture, no logo or frame, promo words in gold
 * beside it. Block style draws two module rows per text row, so its modules are wider than tall.
 */
export function GameQrPreview({ url, promo, style }: { url: string; promo: string; style: QrGameStyle }) {
  const data = useMemo(() => {
    try {
      return { m: qrMatrix(url), promos: qrPromoLines(promo), error: null };
    } catch (e) {
      return { m: null, promos: [], error: e instanceof Error ? e.message : "Can't draw it." };
    }
  }, [url, promo]);
  if (!data.m) return <p className="text-xs text-koba-gold">{data.error}</p>;
  const n = data.m.length;
  const aspect = style === "blocks" ? 0.66 / 2 / 0.52 : 0.72 / 0.6; // module height / width
  const cell = 4;
  return (
    <div className="flex items-center gap-2 rounded-xl bg-[linear-gradient(135deg,#4a5a3a,#6b6f5d_40%,#3d4a5c)] p-2.5">
      <svg viewBox={`0 0 ${n * cell} ${n * cell * aspect}`} width={n * cell} className="max-w-[55%] shrink-0" aria-label="In-game QR preview">
        {data.m.map((row, y) => row.map((dark, x) => (dark ? null : <rect key={`${x}-${y}`} x={x * cell} y={y * cell * aspect} width={cell + 0.05} height={cell * aspect + 0.05} fill="#fff" />)))}
      </svg>
      <div className="min-w-0 space-y-0.5 text-[11px] leading-tight [text-shadow:0_1px_1px_#000]">
        {data.promos.map((p, i) => (
          <p key={i} className={i < 2 ? "font-bold text-[#FFD700]" : i === 3 ? "font-bold text-white" : "text-white"}>
            {p}
          </p>
        ))}
      </div>
    </div>
  );
}
