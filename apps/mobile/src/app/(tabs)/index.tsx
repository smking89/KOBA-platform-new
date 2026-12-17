import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Image, Pressable, Text, View } from "react-native";
import { Avatar } from "@/components/Avatar";
import { SignInCard } from "@/components/SignIn";
import { Big, Card, Label, Note, P, Screen } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { FOOTER } from "@/lib/config";
import { C, F } from "@/lib/theme";
import type { Me } from "@/lib/types";

export default function Home() {
  const { session } = useAuth();
  const me = useApi<Me>(session ? "/v1/me" : null);
  const unread = useApi<{ unread: number }>(session ? "/v1/me/messages/unread" : null, { every: 20_000 });
  return (
    <Screen title="KOBA">
      <View style={{ alignItems: "center", paddingVertical: 6 }}>
        <Image source={require("../../../assets/wordmark.png")} style={{ width: 220, height: 71 }} resizeMode="contain" />
      </View>
      {!session ? (
        <>
          <Big size={30}>Rust Console. Your way.</Big>
          <P muted>Your KOBA Score, server maps and chats with other players, in your pocket.</P>
          <SignInCard why="See your rank, open your chats and use KOBA maps." />
        </>
      ) : (
        <>
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Avatar uri={me.data?.avatar} name={me.data?.username ?? "K"} size={52} />
              <View style={{ flex: 1 }}>
                <Label>{me.data?.account_type === "business" ? "Business account" : "Welcome back"}</Label>
                <Text style={{ fontFamily: F.display, color: C.white, fontSize: 22 }} numberOfLines={1}>
                  {me.data?.gamertag ?? me.data?.username ?? "…"}
                </Text>
              </View>
            </View>
            {me.data?.rank ? (
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
                <Stat label="KOBA Score" value={String(me.data.rank.score)} gold />
                <Stat label="Tier" value={me.data.rank.tier} />
                <Stat label="Level" value={String(me.data.rank.level)} />
              </View>
            ) : me.data ? (
              <P muted>Link your gamertag on koba.games to get a KOBA Score.</P>
            ) : null}
            {me.error ? <P>{me.error}</P> : null}
          </Card>
          {me.data?.account_type === "business" ? (
            <Tile title="Servers" line="Your KOBAbot dashboard" onPress={() => void WebBrowser.openBrowserAsync("https://beta.koba.games/dashboard")} />
          ) : null}
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Tile title="Chats" line={unread.data?.unread ? `${unread.data.unread} unread` : "All read"} onPress={() => router.navigate("/messages")} hot={!!unread.data?.unread} />
            <Tile title="Ranks" line="Top players" onPress={() => router.navigate("/rankings")} />
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Tile title="Maps" line="Any seed, any size" onPress={() => router.navigate("/maps")} />
            <Tile title="Me" line="Account" onPress={() => router.navigate("/me")} />
          </View>
        </>
      )}
      <Note>{FOOTER}</Note>
    </Screen>
  );
}

function Stat({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Label>{label}</Label>
      <Text style={{ fontFamily: F.display, fontSize: 24, color: gold ? C.gold : C.white }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function Tile({ title, line, onPress, hot }: { title: string; line: string; onPress: () => void; hot?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flex: 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      <Card style={{ minHeight: 92, justifyContent: "flex-end" }}>
        <Big size={24}>{title}</Big>
        <Text style={{ fontFamily: F.textMedium, color: hot ? C.gold : C.muted, fontSize: 13 }}>{line}</Text>
      </Card>
    </Pressable>
  );
}
