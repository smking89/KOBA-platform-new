// A server card: map picture across the top, community, players online, map size and when it last wiped.
// "View map" grows the strip into the whole square map, like the Rivals server cards.
import { Image } from "expo-image";
import { useState } from "react";
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from "react-native";
import { Card, Label } from "@/components/ui";
import { C, F } from "@/lib/theme";
import type { ServerCardInfo } from "@/lib/types";

const ago = (iso: string | null, now: number) => {
  if (!iso) return "–";
  const h = Math.floor((now - Date.parse(iso)) / 3_600_000);
  return h < 1 ? "just now" : h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
};

export function ServerCard({ server, now }: { server: ServerCardInfo; now: number }) {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(0);
  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.create(500, "easeInEaseOut", "scaleY"));
    setOpen((o) => !o);
  };
  return (
    <Card style={{ padding: 0, gap: 0 }}>
      <View style={[st.map, open && width ? { height: width } : null]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {server.mapImage ? <Image source={{ uri: server.mapImage }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: C.field }]} />}
        {!open ? <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(5,13,34,0.4)" }]} /> : null}
        {!open ? (
          <View style={st.chips}>
            <Text style={st.chip}>{server.ranked ? "Ranked" : "Unranked"}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={[st.dot, { backgroundColor: server.online ? C.green : C.muted }]} />
              <Text style={st.chip}>{server.online} online</Text>
            </View>
          </View>
        ) : null}
        <View style={st.bottom}>
          <View style={{ flex: 1, opacity: open ? 0 : 1 }}>
            <Text style={st.name} numberOfLines={1}>{server.name}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {server.community.icon ? <Image source={{ uri: server.community.icon }} style={{ width: 16, height: 16, borderRadius: 8 }} /> : null}
              <Text style={st.sub} numberOfLines={1}>{server.community.name}</Text>
            </View>
          </View>
          {server.mapImage ? (
            <Pressable onPress={toggle} hitSlop={8} accessibilityRole="button" accessibilityLabel={open ? "Hide the map" : `View the ${server.name} map`}>
              <Text style={st.mapBtn}>{open ? "Hide map ✕" : "View map"}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: "row", padding: 14 }}>
        <Cell label="Map size" value={server.worldSize ? server.worldSize.toLocaleString("en-US") : "–"} />
        <Cell label="Last wipe" value={ago(server.lastWipeAt, now)} />
        <Cell label="Seed" value={server.seed ? String(server.seed) : "–"} />
      </View>
    </Card>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Label>{label}</Label>
      <Text style={{ fontFamily: F.display, fontSize: 17, color: C.white, marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  map: { height: 130, overflow: "hidden", borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  chips: { position: "absolute", left: 12, right: 12, top: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chip: { color: C.white, fontFamily: F.display, fontSize: 12.5, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 3 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  bottom: { position: "absolute", left: 12, right: 12, bottom: 8, flexDirection: "row", alignItems: "flex-end", gap: 10 },
  name: { color: C.white, fontFamily: F.display, fontSize: 18, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 3 },
  sub: { color: "rgba(255,255,255,0.75)", fontFamily: F.text, fontSize: 12.5 },
  mapBtn: { color: C.white, fontFamily: F.display, fontSize: 13, textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 3, paddingBottom: 2 },
});
