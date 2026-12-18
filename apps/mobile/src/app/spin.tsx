// The free-spin wheel, the same as the KOBA Rivals app: the same wheel GIFs (one per landing pocket), the same
// sounds, buzz, confetti, light rays and "YOU WON!" pop-up, and the same odds. Spins come from the KOBA account,
// so a spin used here is gone in Rivals too (and the other way round).
import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import Svg, { Path } from "react-native-svg";
import { LookSwatch } from "@/components/astro/Looks";
import { PrizeIcon } from "@/components/astro/icons";
import { BigTitle, Confetti, PopIn, Rays, buzz } from "@/components/fx";
import { Button, Card, Label, P } from "@/components/ui";
import { ApiFail, call } from "@/lib/api";
import { ASTRO_PATH, equipLook, n, spinWheel, type Astro, type PrizeIcon as PrizeIconName, type Won } from "@/lib/astro";
import { useAuth } from "@/lib/auth";
import { loadSfx, playSfx } from "@/lib/sfx";
import { C, F } from "@/lib/theme";
import { WHEEL_GIFS, WHEEL_GIF_MS, WHEEL_STILLS } from "@/lib/wheel-gifs";

export default function Spin() {
  const { session, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = Math.min(width - 70, 360);
  const [astro, setAstro] = useState<Astro | null>(null);
  const [error, setError] = useState("");
  const [spinning, setSpinning] = useState(false);
  const [won, setWon] = useState<Won | null>(null);
  const [gifIndex, setGifIndex] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => loadSfx(), []);
  const token = session?.token;
  useFocusEffect(useCallback(() => {
    if (!token) return;
    call<Astro>(token, ASTRO_PATH).then(setAstro).catch((e) => setError(e instanceof Error ? e.message : "Something went wrong."));
  }, [token]));

  const go = async () => {
    if (spinning || !token) return;
    setError("");
    setSpinning(true);
    buzz.tap();
    try {
      const res = await spinWheel(token);
      // The wheel GIF for the winning pocket turns and slows onto it (the bot's own wheel, as in Rivals).
      setGifIndex(Math.max(0, Math.min(WHEEL_GIFS.length - 1, res.index)));
      setRound((x) => x + 1);
      playSfx("spin");
      setTimeout(() => {
        setAstro(res.astro);
        setSpinning(false);
        buzz.win();
        playSfx(res.won.type === "look" || (res.won.amount ?? 0) >= 100 ? "big-win" : "win");
        setWon(res.won);
      }, WHEEL_GIF_MS + 120);
    } catch (e) {
      setSpinning(false);
      if (e instanceof ApiFail && e.status === 401) return void signOut();
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  };

  const spins = astro?.spins ?? 0;
  const prizeArt: PrizeIconName = !won || won.type === "points" ? ((won?.amount ?? 0) >= 250 ? "gem" : (won?.amount ?? 0) >= 100 ? "star" : "coin") : (won.type as PrizeIconName);
  return (
    <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* The purple reward glow over the KOBA background, as on the Rivals spin screen. */}
      <LinearGradient colors={["#3a1fb0", "#141a6a", "#050d22"]} style={[StyleSheet.absoluteFill, { opacity: 0.4 }]} pointerEvents="none" />
      <View style={st.top}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/astro"))} hitSlop={8} accessibilityLabel="Back" style={{ padding: 6 }}>
          <Svg width={28} height={28} viewBox="0 0 24 24"><Path d="M15 5 8 12l7 7" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
        </Pressable>
        <Text style={st.topTitle}>Free spin</Text>
        <View style={st.pointsPill}><PrizeIcon name="coin" size={22} /><Text style={st.pointsText}>{n(astro?.points ?? 0)}</Text></View>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18, alignItems: "center", paddingBottom: 40 }}>
        <Text style={st.spinsLeft}>{spins ? `${spins} free spin${spins === 1 ? "" : "s"}` : "No spins right now"}</Text>
        <View style={{ marginTop: 18, marginBottom: 10, width: size, height: size }}>
          {spinning && round ? (
            <Image key={`spin-${round}`} source={WHEEL_GIFS[gifIndex]} style={{ width: size, height: size }} contentFit="contain" autoplay />
          ) : (
            <Image source={WHEEL_STILLS[gifIndex]} style={{ width: size, height: size }} contentFit="contain" />
          )}
        </View>
        {error ? <P center>{error}</P> : null}
        <View style={{ alignSelf: "stretch" }}>
          {spins ? (
            <Button label={spinning ? "Spinning…" : "Spin"} look="gold" busy={spinning} disabled={!astro} onPress={go} />
          ) : (
            <Card><P center>Check in every day. Every 7th day in a row gives you a free spin, and so does day 30.</P></Card>
          )}
        </View>
        <Card style={{ alignSelf: "stretch" }}>
          <Label>What you can win</Label>
          {astro?.wheel
            .reduce<{ label: string; chance: number; icon: PrizeIconName }[]>((list, p) => {
              const same = list.find((x) => x.label === p.label);
              if (same) same.chance += p.chance;
              else list.push({ ...p });
              return list;
            }, [])
            .map((p) => (
              <View key={p.label} style={st.oddsRow}>
                <PrizeIcon name={p.icon} size={26} />
                <Text style={st.oddsLabel}>{p.label}</Text>
                <Text style={st.oddsChance}>{p.chance}%</Text>
              </View>
            ))}
          <Text style={st.fine}>Spins are free. They come from checking in, and you can&apos;t buy them.</Text>
        </Card>
      </ScrollView>

      <Modal visible={Boolean(won)} transparent animationType="fade" onRequestClose={() => setWon(null)}>
        <View style={st.prizeBack}>
          <Confetti />
          <View style={{ alignItems: "center", justifyContent: "center", height: 220 }}>
            <Rays size={380} />
            <PopIn from={0.3}>{won?.look ? <LookSwatch look={won.look} size={140} /> : <PrizeIcon name={prizeArt} size={150} />}</PopIn>
          </View>
          <PopIn delay={150} from={0.4}><BigTitle size={48}>YOU WON!</BigTitle></PopIn>
          <Text style={st.prizeLabel}>{won?.label}</Text>
          <Text style={st.prizeSub}>
            {won?.type === "boost" ? "Use it from Astro: your card shows first to other players for an hour."
              : won?.type === "shield" ? "It saves your streak if you miss a day (after your grace day)."
              : won?.type === "look" ? "Wear it from Astro. Everyone sees it on your card, in every KOBA app."
              : "Points add up as you check in."}
          </Text>
          <View style={{ alignSelf: "stretch", gap: 10, marginTop: 18 }}>
            {won?.look ? (
              <Button label="Wear it" look="gold" onPress={async () => {
                const look = won.look!;
                setWon(null);
                if (token) await equipLook(token, look.kind, look.id).then((r) => setAstro(r.astro)).catch(() => {});
              }} />
            ) : null}
            <Button label={won?.look ? "Later" : "Nice"} look={won?.look ? "ghost" : "gold"} onPress={() => setWon(null)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  top: { height: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10 },
  topTitle: { fontFamily: F.display, fontSize: 17, color: "#fff" },
  pointsPill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, height: 34, borderRadius: 999, backgroundColor: "rgba(4,8,30,0.55)" },
  pointsText: { fontFamily: F.display, fontSize: 16, color: C.gold },
  spinsLeft: { fontFamily: F.big, fontSize: 26, color: "#fff", textShadowColor: "rgba(0,0,20,0.6)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 1 },
  oddsRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  oddsLabel: { flex: 1, fontFamily: F.display, fontSize: 15, color: "#fff" },
  oddsChance: { fontFamily: F.display, fontSize: 15, color: C.gold },
  fine: { fontFamily: F.text, fontSize: 12.5, color: C.muted, marginTop: 4 },
  prizeBack: { flex: 1, backgroundColor: "rgba(4,6,24,0.92)", alignItems: "center", justifyContent: "center", padding: 24 },
  prizeLabel: { fontFamily: F.big, fontSize: 28, color: "#fff", textAlign: "center", marginTop: 8 },
  prizeSub: { fontFamily: F.text, fontSize: 15, lineHeight: 22, color: C.soft, textAlign: "center", marginTop: 6, maxWidth: 320 },
});
