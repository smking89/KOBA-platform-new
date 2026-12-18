// The player's card with their Astro looks on: frame, background, avatar ring and name colour.
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Avatar } from "@/components/Avatar";
import { Card, Label } from "@/components/ui";
import type { CardLook } from "@/lib/astro";
import { C, F } from "@/lib/theme";
import type { Me } from "@/lib/types";
import { Decoration, Effect, NameText } from "./AstroFx";
import { CardBackground, Frame, Ring } from "./Looks";
import { AstroBadge, StreakFlame } from "./icons";

export function PlayerCard({ me, look, streak }: { me: Me | null; look?: CardLook | null; streak?: number }) {
  const name = me?.gamertag ?? me?.username ?? "…";
  const l = look ?? undefined;
  const fx = l?.fx ?? {};
  return (
    <Frame colors={l?.frame} fx={fx.frame}>
      <Card style={{ alignItems: "center", paddingVertical: 20 }}>
        {l?.backgroundImage ? (
          <Image source={{ uri: l.backgroundImage }} style={[StyleSheet.absoluteFill, { borderRadius: 20 }]} contentFit="cover" pointerEvents="none" />
        ) : (
          <CardBackground colors={l?.background} fx={fx.background} />
        )}
        {l?.effect ? <Effect fx={fx.effect} /> : null}
        <View style={{ marginVertical: l?.decoration || l?.decorationImage ? 14 : 0, alignItems: "center", justifyContent: "center" }}>
          <Ring colors={l?.ring} fx={fx.ring} size={80}>
            <Avatar uri={me?.avatar} name={name} size={80} />
          </Ring>
          {l?.decorationImage ? (
            <Image source={{ uri: l.decorationImage }} style={{ position: "absolute", width: 120, height: 120, left: "50%", top: "50%", marginLeft: -60, marginTop: -60 }} contentFit="contain" pointerEvents="none" />
          ) : l?.decoration ? (
            <Decoration fx={fx.decoration} size={80} />
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <NameText color={l?.name ?? C.white} colors={l?.nameColors} fx={fx.name} style={{ fontFamily: F.big, fontSize: 28, textTransform: "uppercase", textShadowColor: "rgba(10,16,60,0.9)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 }} numberOfLines={1}>
            {name}
          </NameText>
          {streak ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: "rgba(5,13,34,0.6)" }} accessibilityLabel={`${streak}-day streak`}>
              <StreakFlame size={16} />
              <Text style={{ fontFamily: F.display, color: C.gold, fontSize: 14 }}>{streak}</Text>
            </View>
          ) : null}
        </View>
        {l?.astro ? <AstroBadge /> : null}
        {me?.rank ? (
          <View style={{ flexDirection: "row", alignSelf: "stretch", marginTop: 4 }}>
            <Cell label="KOBA Score" value={String(me.rank.score)} gold />
            <Cell label="Tier" value={me.rank.tier} />
            <Cell label="Level" value={String(me.rank.level)} />
          </View>
        ) : null}
      </Card>
    </Frame>
  );
}

function Cell({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Label>{label}</Label>
      <Text style={{ fontFamily: F.display, fontSize: 22, color: gold ? C.gold : C.white }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}
