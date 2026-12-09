import { Image } from "expo-image";
import { useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { SignInCard } from "@/components/SignIn";
import { Big, Button, Card, Chip, Field, Label, P, Screen } from "@/components/ui";
import { call } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { API_BASE } from "@/lib/config";
import { C, F } from "@/lib/theme";
import type { MapInfo } from "@/lib/types";

const SIZES = [1500, 2000, 2500, 3000, 3500, 4000, 4500];

/** KOBA's own map of any seed (approximate: KOBA's generator, not the game's), with the KOBA mark. */
export default function Maps() {
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const [seed, setSeed] = useState("");
  const [size, setSize] = useState(3500);
  const [shown, setShown] = useState<{ seed: number; size: number } | null>(null);
  const [info, setInfo] = useState<MapInfo | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!session) return <Screen title="Maps"><SignInCard why="Sign in to draw the map for any seed." /></Screen>;

  async function draw(s = Number(seed)) {
    if (!session) return;
    if (!Number.isInteger(s) || s < 1 || s > 2147483647) return setMsg("Type a seed: a whole number up to 2147483647.");
    setBusy(true);
    setMsg(null);
    try {
      setInfo(await call<MapInfo>(session.token, `/v1/maps/info?seed=${s}&size=${size}`));
      setShown({ seed: s, size });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Try again.");
    }
    setBusy(false);
  }

  const px = width - 64;
  return (
    <Screen title="Maps">
      <Card>
        <Label>Seed</Label>
        <Field value={seed} onChangeText={(t) => setSeed(t.replace(/\D/g, ""))} placeholder="e.g. 11505" keyboardType="number-pad" returnKeyType="go" onSubmitEditing={() => draw()} />
        <Label>World size</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {SIZES.map((z) => <Chip key={z} label={`${z / 1000}k`} on={size === z} onPress={() => setSize(z)} />)}
        </View>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
          <View style={{ flex: 1 }}><Button label="Show map" busy={busy} onPress={() => draw()} /></View>
          <Button label="Random" look="ghost" onPress={() => { const r = 1 + Math.floor(Math.random() * 2147483646); setSeed(String(r)); void draw(r); }} />
        </View>
        {msg ? <P>{msg}</P> : null}
      </Card>
      {shown ? (
        <Card style={{ alignItems: "center" }}>
          <Big size={22}>Seed {shown.seed} · {shown.size / 1000}k</Big>
          <Image
            source={{ uri: `${API_BASE}/v1/maps/render?seed=${shown.seed}&size=${shown.size}&px=512`, headers: { authorization: `Bearer ${session.token}` } }}
            style={{ width: px, height: px, borderRadius: 12 }}
            contentFit="contain"
            transition={200}
          />
          {info ? (
            <View style={{ flexDirection: "row", justifyContent: "space-around", alignSelf: "stretch" }}>
              <Stat label="Land" value={`${info.landPercent}%`} />
              <Stat label="Grid" value={`${info.gridSquares}×${info.gridSquares}`} />
              <Stat label="Monuments" value={String(info.monuments.length)} />
            </View>
          ) : null}
          <P muted center>KOBA&apos;s drawing of this seed. Close to the game, not exact.</P>
        </Card>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: "center" }}>
      <Label>{label}</Label>
      <Text style={{ fontFamily: F.display, fontSize: 20, color: C.white }}>{value}</Text>
    </View>
  );
}
