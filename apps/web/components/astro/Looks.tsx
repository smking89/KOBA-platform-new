// Astro card looks drawn with CSS gradients and, for animated looks, SVG and CSS animations (AstroFx.tsx):
// the same looks and colours as the KOBA app and Rivals.
import type { CSSProperties, ReactNode } from "react";
import { Decoration, Effect, FxBackground, FxRing, NameText, frameStyle } from "./AstroFx";

export type LookKind = "frame" | "name" | "ring" | "background" | "decoration" | "effect";
export type Look = { id: string; kind: LookKind; name: string; colors: string[]; pass?: boolean; fx?: string; streak?: number; jackpot?: boolean; set?: string };
export type LookSet = { id: string; name: string; blurb: string };
export type CardLook = {
  frame?: string[];
  name?: string;
  /** Every colour of an animated name style. */
  nameColors?: string[];
  ring?: string[];
  background?: string[];
  /** Avatar decoration and card effect colours (what's drawn comes from fx). */
  decoration?: string[];
  effect?: string[];
  /** How each worn look moves. */
  fx?: Partial<Record<LookKind, string>>;
  /** Creator cosmetics: pictures over the avatar (1.5x its size) and behind the card. */
  decorationImage?: string;
  backgroundImage?: string;
  astro?: true;
} | null;

export const grad = (colors: string[], dir = "135deg") => (colors.length > 1 ? `linear-gradient(${dir}, ${colors.join(", ")})` : (colors[0] ?? "#fff"));

/** One look as a little tile: a frame, a name colour ("Aa"), an avatar ring, a card background, a decoration or an effect. */
export function LookSwatch({ look, size = 64 }: { look: Pick<Look, "kind" | "colors" | "fx">; size?: number }) {
  const box: CSSProperties = { width: size, height: size, borderRadius: size * 0.24, position: "relative" };
  if (look.kind === "name") {
    return (
      <span className="grid place-items-center border border-white/12 bg-[#0b1638]" style={box}>
        <NameText className="font-big" color={look.colors[0]} colors={look.fx ? look.colors : undefined} fx={look.fx} style={{ fontSize: size * 0.42 }}>
          Aa
        </NameText>
      </span>
    );
  }
  if (look.kind === "ring") {
    return (
      <span className="grid place-items-center border border-white/12 bg-[#0b1638]" style={box}>
        <FxRing colors={look.colors} fx={look.fx} size={size * 0.52}>
          <span className="block rounded-full bg-[#14204a]" style={{ width: size * 0.52, height: size * 0.52 }} />
        </FxRing>
      </span>
    );
  }
  if (look.kind === "decoration") {
    const av = size * 0.56;
    return (
      <span className="grid place-items-center border border-white/12 bg-[#0b1638]" style={{ ...box, overflow: "visible" }}>
        <span className="relative block rounded-full bg-gradient-to-b from-[#24356e] to-[#14204a]" style={{ width: av, height: av }}>
          <Decoration fx={look.fx} size={av} />
        </span>
      </span>
    );
  }
  if (look.kind === "effect") {
    return (
      <span className="block overflow-hidden border border-white/12 bg-gradient-to-b from-[#16285f] to-[#0a1230]" style={box}>
        <Effect fx={look.fx} scale={0.7} />
      </span>
    );
  }
  if (look.kind === "background") {
    return (
      <span className="block overflow-hidden border border-white/18" style={box}>
        <FxBackground colors={look.colors} fx={look.fx} />
      </span>
    );
  }
  const f = frameStyle(look.colors, look.fx);
  return (
    <span className={`block ${f.className}`} style={{ ...box, ...f.style, padding: size * 0.09 }}>
      <span className="block h-full w-full bg-[#0a1230]" style={{ borderRadius: size * 0.17 }} />
    </span>
  );
}

/** A coloured (maybe animated) ring around an avatar (`size` is the avatar's size). */
export function Ring({ colors, fx, size, children }: { colors?: string[]; fx?: string; size: number; children: ReactNode }) {
  return (
    <FxRing colors={colors} fx={fx} size={size}>
      {children}
    </FxRing>
  );
}
