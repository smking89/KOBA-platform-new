// The Astro free-spin wheel, drawn from code in KOBA colours (navy wedges, red rim, gold pointer).
// Same eight pockets and odds as Rivals: they come from the central account. `turn` animates in degrees.
import { Animated, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import type { Pocket } from "@/lib/astro";
import { F } from "@/lib/theme";
import { PrizeIcon, at } from "./icons";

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

export function Wheel({ size, pockets, turn }: { size: number; pockets: Pocket[]; turn: Animated.AnimatedInterpolation<string> | string }) {
  const r = size / 2;
  const step = 360 / Math.max(1, pockets.length);
  return (
    <View style={{ width: size, height: size }}>
      {/* Soft red glow behind the plate (blends, no hard edge). */}
      <Svg width={size * 1.4} height={size * 1.4} viewBox="0 0 100 100" style={{ position: "absolute", left: -size * 0.2, top: -size * 0.2 }} pointerEvents="none">
        <Defs>
          <RadialGradient id="glow" cx="50" cy="50" r="50">
            <Stop offset="0" stopColor="#f80801" stopOpacity="0.32" />
            <Stop offset="0.55" stopColor="#1d3a9e" stopOpacity="0.18" />
            <Stop offset="1" stopColor="#050d22" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="50" r="50" fill="url(#glow)" />
      </Svg>

      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill}>
        <Circle cx={r} cy={r} r={r} fill="#050d22" />
        <Circle cx={r} cy={r} r={r - 2} fill="none" stroke="#f80801" strokeWidth={Math.max(3, size * 0.016)} />
        <Circle cx={r} cy={r} r={r - 9} fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth={Math.max(2, size * 0.012)} />
      </Svg>

      <Animated.View style={{ position: "absolute", width: size, height: size, transform: [{ rotate: turn }] }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="wA" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#1d3a9e" />
              <Stop offset="1" stopColor="#13235f" />
            </LinearGradient>
            <LinearGradient id="wB" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#111a3d" />
              <Stop offset="1" stopColor="#0a0f26" />
            </LinearGradient>
          </Defs>
          {pockets.map((_, i) => (
            <Path key={i} d={wedge(r, r, r - 6, i * step - step / 2, i * step + step / 2)} fill={i % 2 ? "url(#wB)" : "url(#wA)"} stroke="#ffffff" strokeOpacity={0.18} strokeWidth={1} />
          ))}
          <Circle cx={r} cy={r} r={r * 0.26} fill="#050d22" stroke="#ffffff" strokeOpacity={0.25} strokeWidth={2} />
        </Svg>
        {pockets.map((p, i) => (
          <View key={i} style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${i * step}deg` }] }]} pointerEvents="none">
            <View style={{ position: "absolute", left: r - size * 0.11, top: size * 0.1, width: size * 0.22, alignItems: "center" }}>
              {/* Counter-turned so every label reads upright while the wheel is at rest. */}
              <View style={{ alignItems: "center", transform: [{ rotate: `${-i * step}deg` }] }}>
                <PrizeIcon name={p.icon} size={size * 0.12} />
                <Text numberOfLines={2} style={[st.pocket, { fontSize: Math.max(9, size * 0.032) }]}>
                  {p.label.replace("Profile ", "").replace("Streak ", "")}
                </Text>
              </View>
            </View>
          </View>
        ))}
      </Animated.View>

      {/* The pointer at the top. */}
      <Svg width={size * 0.2} height={size * 0.15} viewBox="0 0 44 32" style={{ position: "absolute", left: r - size * 0.1, top: -size * 0.05 }} pointerEvents="none">
        <Path d="M22 30 3 4h38Z" fill="#ffc531" stroke="#8a5a00" strokeWidth="2" strokeLinejoin="round" />
        <Path d="M22 22 12 8h20Z" fill="#fff4cc" opacity="0.6" />
      </Svg>

      {/* The hub: KOBA red with a white K-dot. */}
      <Svg width={size * 0.2} height={size * 0.2} viewBox="0 0 44 44" style={{ position: "absolute", left: r - size * 0.1, top: r - size * 0.1 }} pointerEvents="none">
        <Circle cx="22" cy="22" r="21" fill="#8f0600" />
        <Circle cx="22" cy="22" r="17" fill="#f80801" />
        <Circle cx="22" cy="22" r="6" fill="#ffffff" />
      </Svg>
    </View>
  );
}

const st = StyleSheet.create({
  pocket: { fontFamily: F.display, color: "#fff", textAlign: "center", lineHeight: 13, marginTop: 2, textShadowColor: "rgba(0,0,30,0.8)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 },
});
