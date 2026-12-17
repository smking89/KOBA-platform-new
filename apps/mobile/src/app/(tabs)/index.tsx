import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Image, Pressable, Text, View } from "react-native";
import { PlayerCard } from "@/components/astro/PlayerCard";
import { SignInCard } from "@/components/SignIn";
import { Big, Card, Note, P, Screen } from "@/components/ui";
import { useApi } from "@/lib/api";
import { ASTRO_PATH, type Astro } from "@/lib/astro";
import { useAuth } from "@/lib/auth";
import { FOOTER } from "@/lib/config";
import { C, F } from "@/lib/theme";
import type { Me } from "@/lib/types";

export default function Home() {
  const { session } = useAuth();
  const me = useApi<Me>(session ? "/v1/me" : null);
  const astro = useApi<Astro>(session ? ASTRO_PATH : null, { every: 60_000 });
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
          {me.data?.account_type === "business" ? <P muted center>Business account</P> : null}
          {/* Your card wears the Astro looks from your KOBA account (the same ones Rivals and the site show). */}
          <Pressable onPress={() => router.navigate("/astro")} accessibilityRole="button" accessibilityLabel="Open KOBA Astro">
            <PlayerCard me={me.data} look={astro.data?.card} streak={astro.data?.streak.current} />
          </Pressable>
          {me.data && !me.data.rank ? <P muted>Link your gamertag on koba.games to get a KOBA Score.</P> : null}
          {me.error ? <P>{me.error}</P> : null}
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Tile
              title="Astro"
              line={astro.data ? (astro.data.streak.checkedInToday ? (astro.data.spins ? `${astro.data.spins} free spin${astro.data.spins === 1 ? "" : "s"}` : "Checked in") : "Check in today") : "Spin and looks"}
              onPress={() => router.navigate("/astro")}
              hot={!!astro.data && (!astro.data.streak.checkedInToday || astro.data.spins > 0)}
            />
            <Tile title="Servers" line="Live server cards" onPress={() => router.navigate("/servers")} />
          </View>
          {me.data?.account_type === "business" ? (
            <Tile title="Dashboard" line="Your KOBAbot dashboard" onPress={() => void WebBrowser.openBrowserAsync("https://beta.koba.games/dashboard")} />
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
