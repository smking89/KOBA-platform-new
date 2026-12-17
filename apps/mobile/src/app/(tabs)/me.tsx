import * as WebBrowser from "expo-web-browser";
import { Text, View } from "react-native";
import { Avatar } from "@/components/Avatar";
import { SignInCard } from "@/components/SignIn";
import { Big, Button, Card, Label, Note, P, Screen } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { FOOTER } from "@/lib/config";
import { C, F } from "@/lib/theme";
import type { Me } from "@/lib/types";

const SITE = "https://beta.koba.games";

export default function MeScreen() {
  const { session, signOut } = useAuth();
  const me = useApi<Me>(session ? "/v1/me" : null);
  if (!session) return <Screen title="Me"><SignInCard why="Sign in to see your KOBA account." /><Note>{FOOTER}</Note></Screen>;
  const d = me.data;
  return (
    <Screen title="Me">
      <Card style={{ alignItems: "center", paddingVertical: 22 }}>
        <Avatar uri={d?.avatar} name={d?.username ?? "K"} size={88} />
        <Big size={28}>{d?.username ?? "…"}</Big>
        {d?.gamertag ? (
          <Text style={{ fontFamily: F.textMedium, color: C.soft }}>
            {d.gamertag} {d.gamertag_verified ? "· verified with Xbox" : ""}
          </Text>
        ) : d ? (
          <P muted center>No gamertag linked yet.</P>
        ) : null}
        {d?.rank ? (
          <View style={{ flexDirection: "row", gap: 28, marginTop: 6 }}>
            <View style={{ alignItems: "center" }}><Label>Score</Label><Text style={{ fontFamily: F.display, fontSize: 26, color: C.gold }}>{d.rank.score}</Text></View>
            <View style={{ alignItems: "center" }}><Label>Tier</Label><Text style={{ fontFamily: F.display, fontSize: 26, color: C.white }}>{d.rank.tier}</Text></View>
          </View>
        ) : null}
        {me.error ? <P>{me.error}</P> : null}
      </Card>
      <Button label="My KOBA page and Xbox link" look="go" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/me/profile`)} />
      <Button label="Sign out" look="ghost" onPress={signOut} />
      <Note>{FOOTER}</Note>
    </Screen>
  );
}
