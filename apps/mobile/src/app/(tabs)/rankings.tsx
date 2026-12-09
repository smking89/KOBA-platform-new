import { useState } from "react";
import { Text, View } from "react-native";
import { SignInCard } from "@/components/SignIn";
import { Big, Button, Card, Field, Label, Loading, P, Screen } from "@/components/ui";
import { ApiFail, call, useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { C, F } from "@/lib/theme";
import type { RankPlayer, RankRow } from "@/lib/types";

export default function Rankings() {
  const { session } = useAuth();
  const top = useApi<{ players: RankRow[] }>(session ? "/v1/rankings?limit=50" : null);
  const [tag, setTag] = useState("");
  const [found, setFound] = useState<RankPlayer | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!session) return <Screen title="Rankings"><SignInCard why="Sign in to see the KOBA Score leaderboard." /></Screen>;

  async function look() {
    if (!tag.trim() || !session) return;
    setBusy(true);
    setMsg(null);
    setFound(null);
    try {
      setFound(await call<RankPlayer>(session.token, `/v1/rankings/${encodeURIComponent(tag.trim())}`));
    } catch (e) {
      setMsg(e instanceof ApiFail && e.status === 404 ? "No ranked player with that gamertag." : e instanceof Error ? e.message : "Try again.");
    }
    setBusy(false);
  }

  return (
    <Screen title="Rankings">
      <Card>
        <Label>Find a player</Label>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Field style={{ flex: 1 }} value={tag} onChangeText={setTag} placeholder="Gamertag" autoCapitalize="none" autoCorrect={false} returnKeyType="search" onSubmitEditing={look} />
          <Button label="Find" small busy={busy} onPress={look} />
        </View>
        {msg ? <P muted>{msg}</P> : null}
        {found ? (
          <View style={{ gap: 4 }}>
            <Big size={26}>{found.gamertag}</Big>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Mini label="Score" value={found.score} gold />
              <Mini label="Tier" value={found.tier} />
              <Mini label="Level" value={found.level} />
              <Mini label="Fights" value={found.fights} />
            </View>
          </View>
        ) : null}
      </Card>
      <Card style={{ gap: 0, paddingVertical: 8 }}>
        <Big size={24}>Top players</Big>
        {top.loading && !top.data ? <Loading /> : null}
        {top.error ? <P>{top.error}</P> : null}
        {top.data?.players.length === 0 ? <P muted>No ranked fights yet this season.</P> : null}
        {top.data?.players.map((p) => (
          <View key={p.gamertag} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" }}>
            <Text style={{ width: 34, fontFamily: F.display, fontSize: 18, color: p.rank <= 3 ? C.gold : C.muted, textAlign: "center" }}>{p.rank}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.textBold, color: C.white, fontSize: 15 }} numberOfLines={1}>{p.gamertag}</Text>
              <Text style={{ fontFamily: F.text, color: C.muted, fontSize: 12 }}>{p.tier} · Level {p.level}</Text>
            </View>
            <Text style={{ fontFamily: F.display, color: C.white, fontSize: 18 }}>{p.score}</Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

function Mini({ label, value, gold }: { label: string; value: string | number; gold?: boolean }) {
  return (
    <View style={{ alignItems: "center" }}>
      <Label>{label}</Label>
      <Text style={{ fontFamily: F.display, fontSize: 18, color: gold ? C.gold : C.white }}>{value}</Text>
    </View>
  );
}
