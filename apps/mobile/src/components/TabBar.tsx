import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { C, F } from "@/lib/theme";
import { TabIcon, type TabIconName } from "./TabIcon";

const TABS: Record<string, { label: string; icon: TabIconName }> = {
  index: { label: "Home", icon: "home" },
  rankings: { label: "Ranks", icon: "rank" },
  maps: { label: "Maps", icon: "map" },
  messages: { label: "Chats", icon: "chat" },
  me: { label: "Me", icon: "me" },
};

/** The bottom bar sits flat on the screen's bottom edge (never floating); its shiny icons rise above the bar. */
export function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={[st.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {state.routes.map((r, i) => {
        const t = TABS[r.name];
        if (!t) return null;
        const on = state.index === i;
        return (
          <Pressable key={r.key} onPress={() => navigateToTab(r.key)} style={st.item} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
            <View style={st.lift}>
              <TabIcon name={t.icon} active={on} />
            </View>
            <Text style={[st.label, on && { color: C.white }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: C.tabbar, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 2 },
  item: { flex: 1, alignItems: "center" },
  lift: { marginTop: -14 },
  label: { fontFamily: F.display, fontSize: 11, letterSpacing: 0.6, color: C.gold, textTransform: "uppercase", marginTop: 1 },
});
