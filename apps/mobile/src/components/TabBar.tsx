import type { BottomTabBarProps } from "expo-router/tabs";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";
import { C, F } from "@/lib/theme";
import { TabIcon, type TabIconName } from "./TabIcon";

const TABS: Record<string, { label: string; icon: TabIconName }> = {
  index: { label: "Home", icon: "home" },
  rankings: { label: "Ranks", icon: "rank" },
  maps: { label: "Maps", icon: "map" },
  messages: { label: "DM", icon: "chat" },
  me: { label: "Me", icon: "me" },
};

/** The bar's own height above the phone's navigation bar. Fixed, so nothing inside can make it grow or shrink. */
const BAR_HEIGHT = 42;

/**
 * Room for the phone's own navigation bar (Android buttons, iPhone home bar). It only ever grows: Android can report
 * 0 for a moment while the app starts or the keyboard opens, which used to make the bar jump up and down.
 */
function useSteadyBottom(now: number) {
  const most = useRef(Math.max(initialWindowMetrics?.insets.bottom ?? 0, now));
  if (now > most.current) most.current = now;
  return Math.max(most.current, 8);
}

/** True while the on-screen keyboard is open. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

/**
 * The bottom bar is pinned flat to the screen's bottom edge with a fixed height (never floating, never moving);
 * its shiny icons rise above the bar. While you type it steps aside instead of riding up on top of the keyboard.
 */
export function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const bottom = useSteadyBottom(insets.bottom);
  const typing = useKeyboardOpen();
  if (typing) return null;
  return (
    <View style={[st.bar, { height: BAR_HEIGHT + bottom, paddingBottom: bottom }]}>
      {state.routes.map((r, i) => {
        const t = TABS[r.name];
        if (!t) return null;
        const on = state.index === i;
        return (
          <Pressable key={r.key} onPress={() => navigateToTab(r.key)} style={st.item} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
            <View style={st.lift}>
              <TabIcon name={t.icon} active={on} />
            </View>
            <Text style={[st.label, on && { color: C.white }]} numberOfLines={1}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "flex-start", backgroundColor: C.tabbar, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 2, overflow: "visible" },
  item: { flex: 1, height: BAR_HEIGHT - 3, alignItems: "center", justifyContent: "flex-start" },
  lift: { marginTop: -14, height: 34 },
  label: { fontFamily: F.display, fontSize: 11, lineHeight: 15, letterSpacing: 0.6, color: C.gold, textTransform: "uppercase", marginTop: 1 },
});
