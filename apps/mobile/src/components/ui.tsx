import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, F } from "@/lib/theme";

/** A screen: centred top-bar title (Rivals layout) over a scrolling column. `back` adds a back arrow (pushed screens). */
export function Screen({ title, children, scroll = true, right, back }: { title: string; children: ReactNode; scroll?: boolean; right?: ReactNode; back?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={s.topbar}>
        {back ? (
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={s.topLeft}>
            <Svg width={26} height={26} viewBox="0 0 24 24"><Path d="M15 5 8 12l7 7" stroke={C.white} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
          </Pressable>
        ) : null}
        <Text style={s.topTitle}>{title}</Text>
        {right ? <View style={s.topRight}>{right}</View> : null}
      </View>
      {scroll ? (
        <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
    </View>
  );
}

/** Blue glossy panel with a shine across the top, like the website's .card. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <LinearGradient colors={[C.cardTop, C.cardBottom]} style={[s.card, style]}>
      <LinearGradient colors={["rgba(255,255,255,0.16)", "rgba(255,255,255,0)"]} style={s.shine} pointerEvents="none" />
      {children}
    </LinearGradient>
  );
}

const LOOKS = {
  primary: { colors: ["#ff4b3e", C.redDark] as const, edge: "#8f0600", text: C.white },
  go: { colors: ["#4fe395", "#16a85b"] as const, edge: "#0d6b3a", text: C.white },
  gold: { colors: ["#ffe17a", "#f0a10f"] as const, edge: "#9a6200", text: "#3b1d00" },
  ghost: { colors: ["#141d40", "#141d40"] as const, edge: "#0a0f26", text: C.white },
};

/** Shiny pill button that presses in. */
export function Button({ label, onPress, look = "primary", busy, disabled, small }: { label: string; onPress: () => void; look?: keyof typeof LOOKS; busy?: boolean; disabled?: boolean; small?: boolean }) {
  const l = LOOKS[look];
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [{ opacity: disabled ? 0.5 : 1, transform: [{ translateY: pressed ? 3 : 0 }, { scale: pressed ? 0.97 : 1 }] }]}>
      {({ pressed }) => (
        <View style={[s.btnEdge, { backgroundColor: l.edge, paddingBottom: pressed ? 1 : 4 }]}>
          <LinearGradient colors={l.colors} style={[s.btn, small && s.btnSmall, look === "ghost" && s.ghostBorder]}>
            {busy ? <ActivityIndicator color={l.text} /> : <Text style={[s.btnText, small && { fontSize: 14 }, { color: l.text }]}>{label}</Text>}
          </LinearGradient>
        </View>
      )}
    </Pressable>
  );
}

/** Selected chip = navy + 2px white border + bold white text (koba's rule: no red tints). */
export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  return <TextInput placeholderTextColor="rgba(154,161,181,0.6)" {...props} style={[s.field, props.style]} />;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
}

export function Big({ children, size = 34, color = C.white }: { children: ReactNode; size?: number; color?: string }) {
  return <Text style={[s.big, { fontSize: size, color }]}>{children}</Text>;
}

export function P({ children, muted, center }: { children: ReactNode; muted?: boolean; center?: boolean }) {
  return <Text style={[s.p, muted && { color: C.muted }, center && { textAlign: "center" }]}>{children}</Text>;
}

export function Note({ children }: { children: ReactNode }) {
  return <Text style={s.note}>{children}</Text>;
}

export function Loading() {
  return <ActivityIndicator color={C.white} style={{ marginVertical: 24 }} />;
}

export const s = StyleSheet.create({
  topbar: { height: 52, alignItems: "center", justifyContent: "center" },
  topTitle: { fontFamily: F.display, fontSize: 20, color: C.white, letterSpacing: 1.5, textTransform: "uppercase", textShadowColor: "rgba(10,16,60,0.8)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  topRight: { position: "absolute", right: 14 },
  topLeft: { position: "absolute", left: 10, padding: 4 },
  body: { padding: 16, paddingBottom: 40, gap: 14 },
  card: { borderRadius: 20, borderWidth: 1, borderColor: "rgba(120,150,255,0.22)", padding: 16, gap: 10, overflow: "hidden" },
  shine: { position: "absolute", left: 0, right: 0, top: 0, height: 40 },
  btnEdge: { borderRadius: 999 },
  btn: { minHeight: 46, borderRadius: 999, paddingHorizontal: 22, alignItems: "center", justifyContent: "center" },
  btnSmall: { minHeight: 36, paddingHorizontal: 14 },
  ghostBorder: { borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  btnText: { fontFamily: F.display, fontSize: 16, letterSpacing: 0.5, textShadowColor: "rgba(0,0,0,0.35)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.field, paddingHorizontal: 14, paddingVertical: 8 },
  chipOn: { borderWidth: 2, borderColor: C.white, backgroundColor: "#1b2a5e" },
  chipText: { fontFamily: F.displaySemi, color: C.muted, fontSize: 14 },
  chipTextOn: { color: C.white, fontFamily: F.display },
  field: { borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.field, paddingHorizontal: 12, paddingVertical: 11, color: C.white, fontFamily: F.text, fontSize: 16 },
  label: { fontFamily: F.display, fontSize: 12.5, letterSpacing: 1.3, color: C.muted, textTransform: "uppercase" },
  big: { fontFamily: F.big, textTransform: "uppercase", textShadowColor: "rgba(10,16,60,0.9)", textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 2 },
  p: { fontFamily: F.text, fontSize: 15, color: C.soft, lineHeight: 21 },
  note: { fontFamily: F.text, fontSize: 12, color: C.muted, textAlign: "center" },
});
