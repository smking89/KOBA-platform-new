// KOBA Astro animated looks on the web: avatar decorations, card effects, animated names, rings, frames and
// backgrounds, drawn from astro-art.ts with SVG and CSS animations. The same file is used by the KOBA site and the
// KOBA Rivals site: keep the copies identical.
import { useId, type CSSProperties, type ReactNode } from "react";
import { DECORATIONS, DIAMOND_TILE, particleShapes, particles, type Layer, type Paint, type Shape } from "./astro-art";

const CSS = `
@keyframes afx-spin{to{transform:rotate(360deg)}}
@keyframes afx-spinBack{to{transform:rotate(-360deg)}}
@keyframes afx-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4%)}}
@keyframes afx-sway{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
@keyframes afx-pulse{0%,100%{transform:scale(.6);opacity:.3}50%{transform:scale(1.1);opacity:1}}
@keyframes afx-flicker{0%,100%{opacity:1}18%{opacity:.65}32%{opacity:.95}47%{opacity:.45}63%{opacity:1}80%{opacity:.7}}
@keyframes afx-breathe{0%,100%{opacity:.6;transform:scale(.97)}50%{opacity:1;transform:scale(1.03)}}
@keyframes afx-drop{0%{transform:translateY(8%);opacity:0}30%{opacity:1}100%{transform:translateY(-10%);opacity:0}}
@keyframes afx-fall{0%{top:-10%;transform:translateX(0) rotate(0)}100%{top:110%;transform:translateX(var(--sway)) rotate(var(--spin))}}
@keyframes afx-rise{0%{top:110%;opacity:0;transform:translateX(0) scale(.7)}15%{opacity:1}85%{opacity:.9}100%{top:-10%;opacity:0;transform:translateX(var(--sway)) scale(1.1)}}
@keyframes afx-twinkle{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}
@keyframes afx-wander{0%,100%{transform:translate(0,0);opacity:.3}25%{transform:translate(var(--sway),-12px);opacity:1}50%{transform:translate(calc(var(--sway) * -.5),6px);opacity:.5}75%{transform:translate(calc(var(--sway) * .4),-4px);opacity:1}}
@keyframes afx-streak{0%{transform:translate(-60px,-30px) rotate(26deg);opacity:0}10%{opacity:1}60%{opacity:0}100%{transform:translate(300px,146px) rotate(26deg);opacity:0}}
@keyframes afx-pos{to{background-position:300% 50%}}
@keyframes afx-tile{to{background-position:40px 40px}}
@keyframes afx-glow{0%,100%{box-shadow:0 0 4px 1px var(--c1),0 0 0 0 var(--c2)}50%{box-shadow:0 0 14px 4px var(--c1),0 0 26px 6px var(--c2)}}
@keyframes afx-rad{0%,100%{opacity:.35}40%{opacity:.7}45%{opacity:.3}50%{opacity:.8}}
.afx{animation-iteration-count:infinite;animation-timing-function:ease-in-out}
.afx-lin{animation-timing-function:linear}
@media (prefers-reduced-motion: reduce){.afx{animation:none!important}}
`;

/** The keyframes, once per page (React hoists and dedupes it). */
export function AstroFxStyles() {
  return (
    <style href="koba-astro-fx" precedence="medium">
      {CSS}
    </style>
  );
}

const anim = (name: string, dur: number, delay = 0, linear = false): { className: string; style: CSSProperties } => ({
  className: `afx${linear ? " afx-lin" : ""}`,
  style: { animationName: `afx-${name}`, animationDuration: `${dur}s`, animationDelay: `${delay}s` },
});

/** Turns shapes into SVG elements, with their gradients. */
export function Shapes({ shapes, id }: { shapes: Shape[]; id: string }) {
  const defs: ReactNode[] = [];
  const paint = (p: Paint | undefined, key: string): string | undefined => {
    if (!p || typeof p === "string") return p;
    const gid = `${id}-${key}`;
    if ("lin" in p) {
      defs.push(
        <linearGradient key={gid} id={gid} x1={p.x1 ?? 0} y1={p.y1 ?? 0} x2={p.x2 ?? 1} y2={p.y2 ?? 0}>
          {p.lin.map((c, i) => <stop key={i} offset={p.lin.length > 1 ? i / (p.lin.length - 1) : 0} stopColor={c} />)}
        </linearGradient>,
      );
    } else {
      defs.push(
        <radialGradient key={gid} id={gid}>
          {p.rad.map((c, i) => <stop key={i} offset={p.rad.length > 1 ? i / (p.rad.length - 1) : 0} stopColor={c} />)}
        </radialGradient>,
      );
    }
    return `url(#${gid})`;
  };
  const els = shapes.map((s, i) => {
    const common = { fill: paint(s.fill, `f${i}`) ?? "none", stroke: paint(s.stroke, `s${i}`), strokeWidth: s.w, opacity: s.o, strokeLinecap: s.cap, strokeLinejoin: "round" as const };
    if (s.c) return <circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} {...common} />;
    if (s.e) return <ellipse key={i} cx={s.e[0]} cy={s.e[1]} rx={s.e[2]} ry={s.e[3]} {...common} />;
    return <path key={i} d={s.d} {...common} />;
  });
  return (
    <>
      {defs.length ? <defs>{defs}</defs> : null}
      {els}
    </>
  );
}

const MOVE: Record<string, [string, boolean]> = { spin: ["spin", true], spinBack: ["spinBack", true], bob: ["bob", false], sway: ["sway", false], pulse: ["pulse", false], flicker: ["flicker", false], breathe: ["breathe", false], drop: ["drop", false] };

function LayerSvg({ layer, id }: { layer: Layer; id: string }) {
  const m = layer.motion ? MOVE[layer.motion] : undefined;
  const a = m ? anim(m[0], layer.dur ?? 2, layer.delay ?? 0, m[1]) : { className: "", style: {} };
  return (
    <svg viewBox="0 0 120 120" className={a.className} style={{ ...a.style, position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", transformOrigin: "50% 50%" }} aria-hidden>
      <Shapes shapes={layer.shapes} id={id} />
    </svg>
  );
}

/** An avatar decoration over an avatar of `size` px (put it inside the avatar's box, which must be position: relative). */
export function Decoration({ fx, size }: { fx?: string; size: number }) {
  const id = useId().replace(/:/g, "");
  const layers = fx ? DECORATIONS[fx] : undefined;
  if (!layers) return null;
  const box = size * 1.5;
  return (
    <span aria-hidden style={{ position: "absolute", left: "50%", top: "50%", width: box, height: box, marginLeft: -box / 2, marginTop: -box / 2, pointerEvents: "none", zIndex: 2 }}>
      <AstroFxStyles />
      {layers.map((l, i) => <LayerSvg key={i} layer={l} id={`${id}d${i}`} />)}
    </span>
  );
}

/** A card effect: particles over the whole card (put it inside the card, which must be position: relative). */
export function Effect({ fx, scale = 1 }: { fx?: string; scale?: number }) {
  const id = useId().replace(/:/g, "");
  if (!fx) return null;
  const list = particles(fx);
  if (!list.length) return null;
  return (
    <span aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", borderRadius: "inherit", zIndex: 1 }}>
      <AstroFxStyles />
      {list.map((p, i) => {
        const moving = p.move === "fall" || p.move === "rise";
        const a = anim(p.move, p.dur, p.delay, p.move !== "twinkle" && p.move !== "wander");
        const s = p.size * scale;
        return (
          <span
            key={i}
            className={a.className}
            style={{ ...a.style, position: "absolute", left: `${p.x}%`, top: moving ? "-10%" : `${p.y}%`, width: s, height: s, ["--sway" as string]: `${p.sway}px`, ["--spin" as string]: `${p.spin}deg` }}
          >
            <svg viewBox="0 0 24 24" width={s} height={s} style={{ display: "block", overflow: "visible" }}>
              <Shapes shapes={particleShapes(p.shape, p.color)} id={`${id}p${i}`} />
            </svg>
          </span>
        );
      })}
    </span>
  );
}

/** A player's name in an animated name style (shimmer, rainbow or fire); plain colour otherwise. */
export function NameText({ children, color, colors, fx, style, className }: { children: ReactNode; color?: string; colors?: string[]; fx?: string; style?: CSSProperties; className?: string }) {
  const c = colors?.length ? colors : color ? [color] : undefined;
  if (!fx || !c || c.length < 2) return <span className={className} style={{ ...style, color: color ?? style?.color }}>{children}</span>;
  let bg: string;
  let a = anim("pos", 4, 0, true);
  if (fx === "shimmer") {
    bg = `linear-gradient(100deg, ${c[0]} 0%, ${c[0]} 40%, ${c[1]} 50%, ${c[0]} 60%, ${c[0]} 100%)`;
    a = anim("pos", 3, 0, true);
  } else if (fx === "fire") {
    bg = `linear-gradient(100deg, ${[...c, ...[...c].reverse(), c[0]].join(", ")})`;
    a = anim("pos", 2.2, 0, true);
  } else {
    bg = `linear-gradient(90deg, ${[...c, c[0]].join(", ")})`;
  }
  return (
    <span
      className={`${className ?? ""} ${a.className}`}
      style={{ ...style, ...a.style, textShadow: "none", backgroundImage: bg, backgroundSize: "300% 100%", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", WebkitTextFillColor: "transparent", filter: fx === "fire" ? "drop-shadow(0 0 6px rgba(255,106,0,.55)) drop-shadow(0 2px 1px rgba(10,16,60,.9))" : "drop-shadow(0 2px 1px rgba(10,16,60,.9))" }}
    >
      {children}
    </span>
  );
}

const grad = (colors: string[], dir = "135deg") => (colors.length > 1 ? `linear-gradient(${dir}, ${colors.join(", ")})` : (colors[0] ?? "#fff"));

/** An avatar ring that spins (a turning gradient) or pulses (a breathing neon glow). `size` = the avatar's size. */
export function FxRing({ colors, fx, size, children }: { colors?: string[]; fx?: string; size: number; children: ReactNode }) {
  if (!colors) return <span style={{ position: "relative", display: "inline-grid", placeItems: "center" }}>{children}</span>;
  const pad = Math.max(3, Math.round(size * 0.06));
  const outer = size + pad * 2;
  const box: CSSProperties = { position: "relative", display: "grid", placeItems: "center", width: outer, height: outer, borderRadius: "50%" };
  if (fx === "spin") {
    const a = anim("spin", 3, 0, true);
    return (
      <span style={{ ...box, overflow: "visible" }}>
        <span style={{ position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden" }}>
          <span className={a.className} style={{ ...a.style, position: "absolute", inset: 0, background: `conic-gradient(${[...colors, colors[0]].join(", ")})` }} />
        </span>
        <AstroFxStyles />
        <span style={{ position: "relative", display: "grid", placeItems: "center" }}>{children}</span>
      </span>
    );
  }
  if (fx === "pulse") {
    const a = anim("glow", 2.2);
    return (
      <span className={a.className} style={{ ...box, ...a.style, background: grad(colors), ["--c1" as string]: colors[0], ["--c2" as string]: `${colors[colors.length - 1]}88` }}>
        <AstroFxStyles />
        {children}
      </span>
    );
  }
  return <span style={{ ...box, background: grad(colors) }}>{children}</span>;
}

/** The style for a card frame's border (padding shows it): flowing frames move their gradient around. */
export function frameStyle(colors: string[], fx?: string): { className: string; style: CSSProperties } {
  if (fx === "flow") {
    const a = anim("pos", 5, 0, true);
    return { className: a.className, style: { ...a.style, backgroundImage: `linear-gradient(110deg, ${[...colors, ...colors].join(", ")})`, backgroundSize: "300% 100%" } };
  }
  return { className: "", style: { background: grad(colors) } };
}

const TILE = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><path d='${DIAMOND_TILE}' fill='none' stroke='white' stroke-opacity='0.13' stroke-width='1.4'/></svg>`)}")`;

/** A card background; "drift" adds the KOBA diamond pattern sliding slowly. */
export function FxBackground({ colors, fx }: { colors?: string[]; fx?: string }) {
  if (!colors) return null;
  const a = fx === "drift" ? anim("tile", 6, 0, true) : null;
  return (
    <span aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", borderRadius: "inherit", background: grad(colors, "160deg") }}>
      {a ? (
        <span className={a.className} style={{ ...a.style, position: "absolute", inset: 0, borderRadius: "inherit", backgroundImage: TILE }}>
          <AstroFxStyles />
        </span>
      ) : null}
    </span>
  );
}
