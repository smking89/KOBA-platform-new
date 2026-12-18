// Astro card looks: how each kind is drawn, as a swatch on the Astro screen and on a player's card.
// Same looks and colours as KOBA Rivals (they come from the central account), drawn in the KOBA app's own navy style.
import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import type { Look } from "@/lib/astro";
import { Decoration, Effect, FxBackground, FxFrame, FxRing, NameText } from "./AstroFx";
import { C, F } from "@/lib/theme";

const pair = (colors: string[]): [string, string, ...string[]] => (colors.length >= 2 ? (colors as [string, string, ...string[]]) : [colors[0] ?? C.white, colors[0] ?? C.white]);

/** One look as a little tile: a frame, a name colour ("Aa"), an avatar ring or a card background. */
export function LookSwatch({ look, size = 64 }: { look: Pick<Look, "kind" | "colors" | "fx">; size?: number }) {
  const radius = size * 0.24;
  if (look.kind === "name") {
    return (
      <View style={[st.tile, { width: size, height: size, borderRadius: radius }]}>
        <NameText color={look.colors[0]} colors={look.fx ? look.colors : undefined} fx={look.fx} style={{ fontFamily: F.big, fontSize: size * 0.42 }}>
          Aa
        </NameText>
      </View>
    );
  }
  if (look.kind === "ring") {
    return (
      <View style={[st.tile, { width: size, height: size, borderRadius: radius }]}>
        <FxRing colors={look.colors} fx={look.fx} size={size * 0.52}>
          <View style={{ width: size * 0.52, height: size * 0.52, borderRadius: size, backgroundColor: C.surface2 }} />
        </FxRing>
      </View>
    );
  }
  if (look.kind === "decoration") {
    const av = size * 0.56;
    return (
      <View style={[st.tile, { width: size, height: size, borderRadius: radius }]}>
        <View style={{ width: av, height: av, borderRadius: av, backgroundColor: C.surface2 }}>
          <Decoration fx={look.fx} size={av} />
        </View>
      </View>
    );
  }
  if (look.kind === "effect") {
    return (
      <View style={[st.tile, { width: size, height: size, borderRadius: radius, overflow: "hidden" }]}>
        <Effect fx={look.fx} scale={0.7} radius={radius} />
      </View>
    );
  }
  if (look.kind === "background") {
    return (
      <View style={{ width: size, height: size, borderRadius: radius, borderWidth: 1, borderColor: "rgba(255,255,255,0.18)", overflow: "hidden" }}>
        <FxBackground colors={look.colors} fx={look.fx} radius={radius} />
      </View>
    );
  }
  return (
    <FxFrame colors={look.colors} fx={look.fx} radius={radius} style={{ width: size, height: size, padding: size * 0.09 }}>
      <View style={{ flex: 1, borderRadius: radius * 0.7, backgroundColor: C.cardBottom }} />
    </FxFrame>
  );
}

/** A coloured (maybe animated) ring around an avatar (`size` is the avatar's size). */
export function Ring({ colors, fx, size, children }: { colors?: string[]; fx?: string; size: number; children: ReactNode }) {
  if (!colors) return <>{children}</>;
  return (
    <FxRing colors={colors} fx={fx} size={size}>
      {children}
    </FxRing>
  );
}

/** A card frame: a gradient border around a card (radius matches Card); "flow" frames turn their gradient. */
export function Frame({ colors, fx, children, style }: { colors?: string[]; fx?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <FxFrame colors={colors} fx={fx} style={style}>
      {children}
    </FxFrame>
  );
}

/** A card background drawn over the card's blue (maybe with the drifting diamonds). */
export function CardBackground({ colors, fx }: { colors?: string[]; fx?: string }) {
  return <FxBackground colors={colors} fx={fx} />;
}

const st = StyleSheet.create({
  tile: { alignItems: "center", justifyContent: "center", backgroundColor: C.field, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
});
