// Astro card looks drawn with CSS gradients: the same looks and colours as the KOBA app and Rivals.
import type { CSSProperties, ReactNode } from "react";

export type LookKind = "frame" | "name" | "ring" | "background";
export type Look = { id: string; kind: LookKind; name: string; colors: string[]; pass?: boolean };
export type CardLook = { frame?: string[]; name?: string; ring?: string[]; background?: string[]; astro?: true } | null;

export const grad = (colors: string[], dir = "135deg") => (colors.length > 1 ? `linear-gradient(${dir}, ${colors.join(", ")})` : (colors[0] ?? "#fff"));

/** One look as a little tile: a frame, a name colour ("Aa"), an avatar ring or a card background. */
export function LookSwatch({ look, size = 64 }: { look: Pick<Look, "kind" | "colors">; size?: number }) {
  const box: CSSProperties = { width: size, height: size, borderRadius: size * 0.24 };
  if (look.kind === "name") {
    return (
      <span className="grid place-items-center border border-white/12 bg-[#0b1638]" style={box}>
        <span className="font-big" style={{ fontSize: size * 0.42, color: look.colors[0] }}>
          Aa
        </span>
      </span>
    );
  }
  if (look.kind === "ring") {
    return (
      <span className="grid place-items-center border border-white/12 bg-[#0b1638]" style={box}>
        <span className="grid place-items-center rounded-full" style={{ width: size * 0.66, height: size * 0.66, background: grad(look.colors) }}>
          <span className="rounded-full bg-[#14204a]" style={{ width: size * 0.5, height: size * 0.5 }} />
        </span>
      </span>
    );
  }
  if (look.kind === "background") return <span className="block border border-white/18" style={{ ...box, background: grad(look.colors, "160deg") }} />;
  return (
    <span className="block" style={{ ...box, padding: size * 0.09, background: grad(look.colors) }}>
      <span className="block h-full w-full bg-[#0a1230]" style={{ borderRadius: size * 0.17 }} />
    </span>
  );
}

/** A coloured ring around an avatar (`size` is the avatar's size). */
export function Ring({ colors, size, children }: { colors?: string[]; size: number; children: ReactNode }) {
  if (!colors) return <>{children}</>;
  const pad = Math.max(3, Math.round(size * 0.06));
  return (
    <span className="grid place-items-center rounded-full" style={{ width: size + pad * 2, height: size + pad * 2, background: grad(colors) }}>
      {children}
    </span>
  );
}
