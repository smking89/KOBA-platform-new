// KOBA Astro animated looks in the phone apps: avatar decorations, card effects, animated names, rings, frames and
// backgrounds, drawn from astro-art.ts with react-native-svg and React Native's Animated (native driver where it can).
// The same file is used by the KOBA app and the KOBA Rivals app: keep the copies identical.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, Ellipse, LinearGradient as SvgLinear, Path, RadialGradient, Stop } from "react-native-svg";
import { DECORATIONS, DIAMOND_TILE, particleShapes, particles, type Layer, type Motion, type Paint, type Particle, type Shape } from "./astro-art";

const pair = (colors: string[]): [string, string, ...string[]] => (colors.length >= 2 ? (colors as [string, string, ...string[]]) : [colors[0] ?? "#fff", colors[0] ?? "#fff"]);

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => void (reduceMotion = v)).catch(() => {});

/** A value that runs 0 → 1 over `dur` seconds, forever, starting `delay` seconds in (a negative delay = already running). */
function useLoop(dur: number, delay = 0, native = true) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const ms = Math.max(200, dur * 1000);
    const start = delay < 0 ? ((-delay % dur) / dur) : 0;
    let loop: Animated.CompositeAnimation | null = null;
    let stopped = false;
    v.setValue(start);
    const first = Animated.timing(v, { toValue: 1, duration: ms * (1 - start), delay: delay > 0 ? delay * 1000 : 0, easing: Easing.linear, useNativeDriver: native });
    first.start(({ finished }) => {
      if (!finished || stopped) return;
      v.setValue(0);
      loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: native }));
      loop.start();
    });
    return () => {
      stopped = true;
      first.stop();
      loop?.stop();
    };
  }, [dur, delay, native, v]);
  return v;
}

/** Shapes as react-native-svg elements, with their gradients. */
export function Shapes({ shapes, id }: { shapes: Shape[]; id: string }) {
  const defs: ReactNode[] = [];
  const paint = (p: Paint | undefined, key: string): string | undefined => {
    if (!p || typeof p === "string") return p;
    const gid = `${id}-${key}`;
    if ("lin" in p) {
      defs.push(
        <SvgLinear key={gid} id={gid} x1={String(p.x1 ?? 0)} y1={String(p.y1 ?? 0)} x2={String(p.x2 ?? 1)} y2={String(p.y2 ?? 0)}>
          {p.lin.map((c, i) => <Stop key={i} offset={p.lin.length > 1 ? i / (p.lin.length - 1) : 0} stopColor={c} />)}
        </SvgLinear>,
      );
    } else {
      defs.push(
        <RadialGradient key={gid} id={gid} cx="50%" cy="50%" r="50%">
          {p.rad.map((c, i) => <Stop key={i} offset={p.rad.length > 1 ? i / (p.rad.length - 1) : 0} stopColor={c} />)}
        </RadialGradient>,
      );
    }
    return `url(#${gid})`;
  };
  const els = shapes.map((s, i) => {
    const common = { fill: paint(s.fill, `f${i}`) ?? "none", stroke: paint(s.stroke, `s${i}`), strokeWidth: s.w, opacity: s.o, strokeLinecap: s.cap, strokeLinejoin: "round" as const };
    if (s.c) return <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} {...common} />;
    if (s.e) return <Ellipse key={i} cx={s.e[0]} cy={s.e[1]} rx={s.e[2]} ry={s.e[3]} {...common} />;
    return <Path key={i} d={s.d} {...common} />;
  });
  return (
    <>
      {defs.length ? <Defs>{defs}</Defs> : null}
      {els}
    </>
  );
}

function motionStyle(m: Motion | undefined, t: Animated.Value, box: number) {
  const k = (input: number[], output: (string | number)[]) => t.interpolate({ inputRange: input, outputRange: output as number[] });
  switch (m) {
    case "spin": return { transform: [{ rotate: k([0, 1], ["0deg", "360deg"]) }] };
    case "spinBack": return { transform: [{ rotate: k([0, 1], ["0deg", "-360deg"]) }] };
    case "bob": return { transform: [{ translateY: k([0, 0.5, 1], [0, -0.04 * box, 0]) }] };
    case "sway": return { transform: [{ rotate: k([0, 0.5, 1], ["-3deg", "3deg", "-3deg"]) }] };
    case "pulse": return { opacity: k([0, 0.5, 1], [0.3, 1, 0.3]), transform: [{ scale: k([0, 0.5, 1], [0.6, 1.1, 0.6]) }] };
    case "flicker": return { opacity: k([0, 0.18, 0.32, 0.47, 0.63, 0.8, 1], [1, 0.65, 0.95, 0.45, 1, 0.7, 1]) };
    case "breathe": return { opacity: k([0, 0.5, 1], [0.6, 1, 0.6]), transform: [{ scale: k([0, 0.5, 1], [0.97, 1.03, 0.97]) }] };
    case "drop": return { opacity: k([0, 0.3, 1], [0, 1, 0]), transform: [{ translateY: k([0, 1], [0.08 * box, -0.1 * box]) }] };
    default: return {};
  }
}

function LayerView({ layer, id, box }: { layer: Layer; id: string; box: number }) {
  const t = useLoop(layer.dur ?? 2, layer.delay ?? 0);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, layer.motion ? motionStyle(layer.motion, t, box) : null]}>
      <Svg width={box} height={box} viewBox="0 0 120 120">
        <Shapes shapes={layer.shapes} id={id} />
      </Svg>
    </Animated.View>
  );
}

let ids = 0;
const useUid = (p: string) => useMemo(() => `${p}${++ids}`, [p]);

/** An avatar decoration, centred over an avatar of `size` (put it right after the avatar, inside a box of the avatar's size). */
export function Decoration({ fx, size }: { fx?: string; size: number }) {
  const id = useUid("d");
  const layers = fx ? DECORATIONS[fx] : undefined;
  if (!layers) return null;
  const box = size * 1.5;
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: box, height: box, left: "50%", top: "50%", marginLeft: -box / 2, marginTop: -box / 2 }}>
      {layers.map((l, i) => <LayerView key={i} layer={l} id={`${id}l${i}`} box={box} />)}
    </View>
  );
}

function ParticleView({ p, w, h, id, scale }: { p: Particle; w: number; h: number; id: string; scale: number }) {
  const t = useLoop(p.dur, p.delay);
  const s = p.size * scale;
  const k = (input: number[], output: (string | number)[]) => t.interpolate({ inputRange: input, outputRange: output as number[] });
  const x = (p.x / 100) * w;
  const y = (p.y / 100) * h;
  let style: Record<string, unknown>;
  switch (p.move) {
    case "fall":
      style = { left: x, top: 0, transform: [{ translateY: k([0, 1], [-0.1 * h - s, 1.1 * h]) }, { translateX: k([0, 1], [0, p.sway]) }, { rotate: k([0, 1], ["0deg", `${p.spin}deg`]) }] };
      break;
    case "rise":
      style = { left: x, top: 0, opacity: k([0, 0.15, 0.85, 1], [0, 1, 0.9, 0]), transform: [{ translateY: k([0, 1], [1.1 * h, -0.1 * h - s]) }, { translateX: k([0, 1], [0, p.sway]) }, { scale: k([0, 1], [0.7, 1.1]) }] };
      break;
    case "wander":
      style = { left: x, top: y, opacity: k([0, 0.25, 0.5, 0.75, 1], [0.3, 1, 0.5, 1, 0.3]), transform: [{ translateX: k([0, 0.25, 0.5, 0.75, 1], [0, p.sway, -p.sway * 0.5, p.sway * 0.4, 0]) }, { translateY: k([0, 0.25, 0.5, 0.75, 1], [0, -12, 6, -4, 0]) }] };
      break;
    case "streak":
      style = { left: x, top: y * 0.5, opacity: k([0, 0.1, 0.6, 1], [0, 1, 0, 0]), transform: [{ translateX: k([0, 1], [-60, 300]) }, { translateY: k([0, 1], [-30, 146]) }, { rotate: "26deg" }] };
      break;
    default:
      style = { left: x, top: y, opacity: k([0, 0.5, 1], [0, 1, 0]), transform: [{ scale: k([0, 0.5, 1], [0.4, 1, 0.4]) }] };
  }
  return (
    <Animated.View style={[{ position: "absolute", width: s, height: s }, style as object]}>
      <Svg width={s} height={s} viewBox="0 0 24 24">
        <Shapes shapes={particleShapes(p.shape, p.color)} id={id} />
      </Svg>
    </Animated.View>
  );
}

/** A card effect: particles over the whole card (put it inside the card, as the first child). */
export function Effect({ fx, scale = 1, radius = 20 }: { fx?: string; scale?: number; radius?: number }) {
  const id = useUid("e");
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const list = useMemo(() => (fx ? particles(fx) : []), [fx]);
  if (!list.length) return null;
  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  return (
    <View pointerEvents="none" onLayout={onLayout} style={[StyleSheet.absoluteFill, { overflow: "hidden", borderRadius: radius }]}>
      {box ? list.map((p, i) => <ParticleView key={i} p={p} w={box.w} h={box.h} id={`${id}p${i}`} scale={scale} />) : null}
    </View>
  );
}

/** A name in an animated name style (shimmer, rainbow or fire): the colour moves through the style's colours. */
export function NameText({ children, color, colors, fx, style, numberOfLines }: { children: ReactNode; color?: string; colors?: string[]; fx?: string; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const animated = Boolean(fx && colors && colors.length >= 2);
  const t = useLoop(fx === "fire" ? 1.6 : fx === "shimmer" ? 2.6 : 4, 0, false);
  if (!animated) return <Animated.Text style={[style, color ? { color } : null]} numberOfLines={numberOfLines}>{children}</Animated.Text>;
  const c = colors!;
  const stops = fx === "shimmer" ? [c[0]!, c[0]!, c[1]!, c[0]!] : fx === "fire" ? [...c, ...[...c].reverse().slice(1)] : [...c, c[0]!];
  const input = stops.map((_, i) => i / (stops.length - 1));
  const anim = t.interpolate({ inputRange: input, outputRange: stops });
  const glow = fx === "fire" ? { textShadowColor: "rgba(255,106,0,0.85)", textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } } : null;
  return (
    <Animated.Text style={[style, glow, { color: anim }]} numberOfLines={numberOfLines}>
      {children}
    </Animated.Text>
  );
}

/** An avatar ring: plain gradient, a spinning gradient ("spin") or a breathing neon glow ("pulse"). `size` = the avatar's size. */
export function FxRing({ colors, fx, size, children }: { colors?: string[]; fx?: string; size: number; children: ReactNode }) {
  const t = useLoop(fx === "spin" ? 3 : 2.2);
  if (!colors) return <View style={{ alignItems: "center", justifyContent: "center" }}>{children}</View>;
  const pad = Math.max(3, Math.round(size * 0.06));
  const outer = size + pad * 2;
  if (fx === "spin") {
    const big = outer * 1.5;
    return (
      <View style={{ width: outer, height: outer, alignItems: "center", justifyContent: "center" }}>
        <View style={{ position: "absolute", width: outer, height: outer, borderRadius: outer, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
          <Animated.View style={{ width: big, height: big, transform: [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
            <LinearGradient colors={pair([...colors, colors[0]!])} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
          </Animated.View>
        </View>
        {children}
      </View>
    );
  }
  if (fx === "pulse") {
    return (
      <View style={{ width: outer, height: outer, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          style={{
            position: "absolute",
            width: outer,
            height: outer,
            borderRadius: outer,
            backgroundColor: colors[colors.length - 1],
            opacity: t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.15, 0.55, 0.15] }),
            transform: [{ scale: t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.22, 1] }) }],
          }}
        />
        <LinearGradient colors={pair(colors)} style={{ width: outer, height: outer, borderRadius: outer, alignItems: "center", justifyContent: "center" }}>
          {children}
        </LinearGradient>
      </View>
    );
  }
  return (
    <LinearGradient colors={pair(colors)} style={{ width: outer, height: outer, borderRadius: outer, alignItems: "center", justifyContent: "center" }}>
      {children}
    </LinearGradient>
  );
}

/** A card frame: a gradient border (3 px) around a card; "flow" turns the gradient slowly around the card. */
export function FxFrame({ colors, fx, children, style, radius = 23 }: { colors?: string[]; fx?: string; children: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  const t = useLoop(6);
  const [size, setSize] = useState(0);
  if (!colors) return <View style={style}>{children}</View>;
  if (fx !== "flow") {
    return (
      <LinearGradient colors={pair(colors)} style={[{ borderRadius: radius, padding: 3 }, style]}>
        {children}
      </LinearGradient>
    );
  }
  const onLayout = (e: LayoutChangeEvent) => setSize(Math.ceil(Math.hypot(e.nativeEvent.layout.width, e.nativeEvent.layout.height)));
  return (
    <View onLayout={onLayout} style={[{ borderRadius: radius, padding: 3, overflow: "hidden" }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
        {size ? (
          <Animated.View style={{ width: size, height: size, transform: [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
            <LinearGradient colors={pair([...colors, colors[0]!])} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
          </Animated.View>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** A card background over the card's blue; "drift" slides the KOBA diamond pattern slowly. */
export function FxBackground({ colors, fx, radius = 20 }: { colors?: string[]; fx?: string; radius?: number }) {
  const t = useLoop(6);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  if (!colors) return null;
  const tiles: string[] = [];
  if (fx === "drift" && box) {
    for (let y = 0; y < box.h + 80; y += 40) for (let x = 0; x < box.w + 80; x += 40) tiles.push(DIAMOND_TILE.replace(/(\d+) (\d+)/g, (_, a: string, b: string) => `${Number(a) + x} ${Number(b) + y}`));
  }
  return (
    <View pointerEvents="none" onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      <LinearGradient colors={pair(colors)} style={StyleSheet.absoluteFill} />
      {tiles.length && box ? (
        <Animated.View style={{ position: "absolute", left: -40, top: -40, transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, 40] }) }, { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, 40] }) }] }}>
          <Svg width={box.w + 80} height={box.h + 80}>
            <Path d={tiles.join(" ")} fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth={1.4} />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}
