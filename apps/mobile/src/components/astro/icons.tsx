// Astro prize icons and the streak flame, drawn from code (no art pack).
import { Text } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { F } from "@/lib/theme";
import type { PrizeIcon as PrizeIconName } from "@/lib/astro";

/** A point on a circle, 0° at the top and clockwise. */
export const at = (cx: number, cy: number, rad: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)] as const;
};

function starPath(cx: number, cy: number, outer: number, inner: number) {
  let d = "";
  for (let i = 0; i < 10; i += 1) {
    const [x, y] = at(cx, cy, i % 2 ? inner : outer, (i * 360) / 10);
    d += `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  return `${d}Z`;
}

export function PrizeIcon({ name, size = 24 }: { name: PrizeIconName; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "coin" ? (
        <>
          <Circle cx="12" cy="12" r="10" fill="#e0a400" />
          <Circle cx="12" cy="12" r="8.2" fill="#ffc531" />
          <Path d="M9 7.5v9M9 12l5-4.5M10.6 10.6 14.6 16.5" stroke="#8a5a00" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      ) : null}
      {name === "gem" ? (
        <>
          <Path d="M6 4h12l3.4 5L12 21 2.6 9Z" fill="#38bdf8" />
          <Path d="M6 4 2.6 9H12M18 4l3.4 5H12M12 4v17" stroke="#0b6a94" strokeWidth="1.1" fill="none" />
          <Path d="M6 4h6L9 9Z" fill="#bfeaff" opacity="0.65" />
        </>
      ) : null}
      {name === "boost" ? (
        <>
          <Circle cx="12" cy="12" r="10" fill="rgba(47,209,107,0.18)" />
          <Path d="M13.4 2.5 6 13.2h4.9L10.2 21.5 18 10.6h-5Z" fill="#c8ff5e" stroke="#2fd16b" strokeWidth="1" strokeLinejoin="round" />
        </>
      ) : null}
      {name === "look" ? (
        <>
          <Rect x="2.5" y="4.5" width="19" height="15" rx="3.2" fill="#f80801" opacity="0.22" />
          <Rect x="2.5" y="4.5" width="19" height="15" rx="3.2" stroke="#ff5a4e" strokeWidth="1.6" fill="none" />
          <Circle cx="8.6" cy="10" r="1.7" fill="#ffc531" />
          <Path d="M4.6 17.4 9.8 12l3.2 3.3 2.6-2.4 3.6 4.5Z" fill="#ffb3ad" />
        </>
      ) : null}
      {name === "star" ? <Path d={starPath(12, 12, 10.5, 4.6)} fill="#ffc531" /> : null}
      {name === "shield" ? (
        <>
          <Path d="M12 2.2 20.4 5v6.1c0 5.2-3.4 9.2-8.4 10.7-5-1.5-8.4-5.5-8.4-10.7V5Z" fill="#3d7de0" />
          <Path d="M12 4.4 18.4 6.6v4.5c0 4-2.6 7.1-6.4 8.3-3.8-1.2-6.4-4.3-6.4-8.3V6.6Z" fill="#7db2ff" opacity="0.55" />
          <Path d="m8.4 11.9 2.5 2.5 4.7-4.9" stroke="#08122b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      ) : null}
    </Svg>
  );
}

/** The streak counter's flame (KOBA red with a gold core). */
export function StreakFlame({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 2c1 3.6 5.6 5.9 5.6 11.2A5.6 5.6 0 0 1 12 19a5.6 5.6 0 0 1-5.6-5.8c0-2.4 1.2-4 2.4-5.2.2 1.7 1 2.7 2 3.1C10.6 8 11 4.6 12 2Z" fill="#f80801" />
      <Path d="M12 10.2c.6 1.8 2.6 2.8 2.6 5.1A2.6 2.6 0 0 1 12 18a2.6 2.6 0 0 1-2.6-2.7c0-1.6 1.6-2.6 2.6-5.1Z" fill="#ffc531" />
    </Svg>
  );
}

/** The Astro pass badge on a player's card: a gold star and "ASTRO" in a red-to-violet chip with a gold edge. */
export function AstroBadge() {
  return (
    <LinearGradient
      colors={["#f80801", "#5b1aa8"]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,197,49,0.6)" }}
      accessible
      accessibilityLabel="Astro pass"
    >
      <PrizeIcon name="star" size={13} />
      <Text style={{ fontFamily: F.display, color: "#fff", fontSize: 12, letterSpacing: 0.8 }}>ASTRO</Text>
    </LinearGradient>
  );
}
