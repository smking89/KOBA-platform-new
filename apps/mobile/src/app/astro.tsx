// KOBA Astro: check in every day, spin the free wheel, and wear the card looks you win.
// Everything lives on the central KOBA account, so it matches the site and the Rivals app.
import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, Text, View, useWindowDimensions } from "react-native";
import { LookSwatch } from "@/components/astro/Looks";
import { PlayerCard } from "@/components/astro/PlayerCard";
import { PrizeIcon, StreakFlame } from "@/components/astro/icons";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { WHEEL_GIFS, WHEEL_GIF_MS, WHEEL_STILLS } from "@/lib/wheel-gifs";
import { SignInCard } from "@/components/SignIn";
import { Big, Button, Card, Label, Loading, Note, P, Screen } from "@/components/ui";
import { ApiFail, useApi } from "@/lib/api";
import { ASTRO_PATH, KIND_LABEL, checkIn, equipLook, n, spinWheel, startBoost, type Astro, type LookKind, type PrizeIcon as PrizeIconName, type Won } from "@/lib/astro";
import { useAuth } from "@/lib/auth";
import { C, F } from "@/lib/theme";
import type { Me } from "@/lib/types";

const KINDS: LookKind[] = ["frame", "ring", "name", "background"];

export default function AstroScreen() {
  const { session, signOut } = useAuth();
  const me = useApi<Me>(session ? "/v1/me" : null);
  const loaded = useApi<Astro>(session ? ASTRO_PATH : null, { every: 60_000 });
  const [astro, setAstro] = useState<Astro | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [won, setWon] = useState<Won | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const size = Math.min(width - 70, 340);
  const [gifIndex, setGifIndex] = useState(0);
  const [round, setRound] = useState(0);
  const tester = useApi<{ tester: boolean }>(session ? "/v1/me/astro/test" : null);

  // Back from Test tools (or another screen): read the account again.
  const reloadAstro = loaded.reload;
  useFocusEffect(useCallback(() => void reloadAstro(), [reloadAstro]));

  // The newest copy wins: polled state (changes made in Rivals or on the site) unless we are mid-spin.
  useEffect(() => {
    if (loaded.data && !spinning) setAstro(loaded.data);
  }, [loaded.data, spinning]);

  async function run<T extends { astro: Astro }>(key: string, go: () => Promise<T>, after?: (r: T) => void) {
    if (!session) return;
    setBusy(key);
    setErr(null);
    try {
      const r = await go();
      setAstro(r.astro);
      after?.(r);
    } catch (e) {
      if (e instanceof ApiFail && e.status === 401) return void signOut();
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  const doCheckIn = () =>
    run("checkin", () => checkIn(session!.token), (r) => {
      if (!r.counted || !r.reward) return setToast("Already checked in today. Come back tomorrow.");
      const pts = r.reward.points + r.reward.bonus;
      const spins = Number(r.reward.spin) + Number(Boolean(r.reward.passSpin));
      setToast(`Day ${r.astro.streak.current}: +${pts} points${r.reward.doubled ? " (Astro pass x2)" : ""}${spins ? ` and ${spins === 1 ? "a free spin" : `${spins} free spins`}!` : ""}`);
    });

  const doSpin = () => {
    if (spinning || !session) return;
    setSpinning(true);
    setErr(null);
    spinWheel(session.token)
      .then((r) => {
        // The Rivals wheel art: the GIF for the winning pocket turns and slows onto it, then its still frame stays.
        setGifIndex(Math.max(0, Math.min(WHEEL_GIFS.length - 1, r.index)));
        setRound((x) => x + 1);
        setTimeout(() => {
          setAstro(r.astro);
          setSpinning(false);
          setWon(r.won);
        }, WHEEL_GIF_MS + 120);
      })
      .catch((e) => {
        setSpinning(false);
        if (e instanceof ApiFail && e.status === 401) return void signOut();
        setErr(e instanceof Error ? e.message : "Something went wrong.");
      });
  };

  if (!session) return <Screen title="Astro" back><SignInCard why="Sign in to check in, spin the wheel and wear card looks." /></Screen>;
  if (!astro) return <Screen title="Astro" back>{loaded.error ? <P>{loaded.error}</P> : <Loading />}</Screen>;

  const streak = astro.streak;
  const prizeArt: PrizeIconName = !won || won.type === "points" ? ((won?.amount ?? 0) >= 250 ? "gem" : (won?.amount ?? 0) >= 100 ? "star" : "coin") : (won.type as PrizeIconName);
  const boostLeft = astro.boostUntil ? Math.max(0, Math.ceil((astro.boostUntil - Date.now()) / 60_000)) : 0;

  return (
    <Screen title="Astro" back right={<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><PrizeIcon name="coin" size={20} /><Text style={{ fontFamily: F.display, color: C.gold, fontSize: 15 }}>{n(astro.points)}</Text></View>}>
      <PlayerCard me={me.data} look={astro.card} streak={streak.current} />

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <StreakFlame size={34} />
          <View style={{ flex: 1 }}>
            <Big size={24}>{streak.current ? `${streak.current}-day streak` : "Start a streak"}</Big>
            <Text style={{ fontFamily: F.text, color: C.muted, fontSize: 13 }}>
              {streak.nextMilestone ? `Next milestone: day ${streak.nextMilestone}` : `Longest: ${streak.longest} days`}
              {streak.usingGraceToday ? " · your grace day covers yesterday" : ""}
              {streak.shieldsNeededToday ? ` · uses ${streak.shieldsNeededToday} shield${streak.shieldsNeededToday === 1 ? "" : "s"}` : ""}
            </Text>
          </View>
        </View>
        <Button label={streak.checkedInToday ? "Checked in today" : "Check in"} look="go" disabled={streak.checkedInToday} busy={busy === "checkin"} onPress={doCheckIn} />
        <Text style={{ fontFamily: F.text, color: C.muted, fontSize: 12.5 }}>Every 7th day in a row and day 30 give a free spin.</Text>
      </Card>

      <View style={{ alignItems: "center", gap: 14, paddingVertical: 10 }}>
        <Big size={26}>{astro.spins ? `${astro.spins} free spin${astro.spins === 1 ? "" : "s"}` : "No spins right now"}</Big>
        <View style={{ marginTop: 10 }}>
          {spinning && round ? (
            <Image key={`spin-${round}`} source={WHEEL_GIFS[gifIndex]} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="contain" autoplay />
          ) : (
            <Image source={WHEEL_STILLS[gifIndex]} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="contain" />
          )}
        </View>
      </View>
      <Button label={spinning ? "Spinning…" : "Spin"} look="gold" busy={spinning} disabled={!astro.spins} onPress={doSpin} />
      {err ? <P>{err}</P> : null}
      {tester.data?.tester ? <Button label="Test tools" look="ghost" small onPress={() => router.push("/test-tools")} /> : null}

      <Card>
        <Label>What you can win</Label>
        {astro.wheel
          .reduce<{ label: string; chance: number; icon: PrizeIconName }[]>((list, p) => {
            const same = list.find((x) => x.label === p.label);
            if (same) same.chance += p.chance;
            else list.push({ ...p });
            return list;
          }, [])
          .map((p) => (
            <View key={p.label} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <PrizeIcon name={p.icon} size={24} />
              <Text style={{ flex: 1, fontFamily: F.display, color: C.white, fontSize: 15 }}>{p.label}</Text>
              <Text style={{ fontFamily: F.display, color: C.gold, fontSize: 15 }}>{p.chance}%</Text>
            </View>
          ))}
        <Text style={{ fontFamily: F.text, color: C.muted, fontSize: 12.5 }}>Spins are free. They come from checking in, and you can&apos;t buy them.</Text>
      </Card>

      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Stock icon="boost" label="Boosts" value={astro.boosts} />
          <Stock icon="shield" label="Shields" value={astro.shields} />
          <Stock icon="look" label="Looks" value={astro.owned.length} />
        </View>
        {boostLeft ? <P muted center>Boosted: your card shows first for {boostLeft} more min.</P> : null}
        {astro.boosts ? <Button label="Use a boost (1 hour)" look="primary" small busy={busy === "boost"} onPress={() => run("boost", () => startBoost(session.token))} /> : null}
      </Card>

      {KINDS.map((kind) => {
        const looks = astro.looks.filter((l) => l.kind === kind);
        return (
          <Card key={kind}>
            <Label>{KIND_LABEL[kind]}</Label>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {looks.map((l) => {
                const owned = astro.owned.includes(l.id);
                const on = astro.equipped[kind] === l.id;
                return (
                  <Pressable
                    key={l.id}
                    disabled={!owned || busy !== null}
                    onPress={() => run(`eq-${l.id}`, () => equipLook(session.token, kind, on ? null : l.id))}
                    accessibilityRole="button"
                    accessibilityLabel={owned ? `${on ? "Take off" : "Wear"} ${l.name}` : `${l.name}, ${l.pass ? "comes with the Astro pass" : "not won yet"}`}
                    style={{ alignItems: "center", width: 70, opacity: owned ? 1 : 0.35 }}
                  >
                    <View style={{ borderRadius: 18, borderWidth: 2, borderColor: on ? C.white : "transparent", padding: 2 }}>
                      <LookSwatch look={l} size={58} />
                    </View>
                    <Text style={{ fontFamily: on ? F.display : F.text, color: on ? C.white : C.muted, fontSize: 11.5, textAlign: "center", marginTop: 4 }} numberOfLines={2}>
                      {owned ? l.name : l.pass ? "Astro pass" : "Locked"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        );
      })}

      {astro.history.length ? (
        <Card>
          <Label>Recent</Label>
          {astro.history.slice(0, 6).map((h) => (
            <Text key={`${h.at}-${h.label}`} style={{ fontFamily: F.text, color: C.soft, fontSize: 14 }}>{h.label}</Text>
          ))}
        </Card>
      ) : null}
      {!astro.linkedApps?.includes("rivals") ? (
        <Card>
          <Label>Astro in KOBA Rivals?</Label>
          <P muted>Bring it here: in KOBA Rivals open Settings, then KOBA account, then Link, and sign in with this same KOBA account. Your streak, spins and looks move over once and stay in sync after that.</P>
        </Card>
      ) : null}
      <Note>KOBA Astro is on your KOBA account: the same streak, spins and looks on the site and in Rivals.{astro.pass?.active ? " Your Astro pass is on: double check-in points and an extra free spin each week." : " Astro pass looks come with the Astro pass."}</Note>

      <Modal visible={!!toast} transparent animationType="fade" onRequestClose={() => setToast(null)}>
        <Pressable onPress={() => setToast(null)} style={{ flex: 1, backgroundColor: "rgba(5,13,34,0.7)", alignItems: "center", justifyContent: "center", padding: 28 }}>
          <Card style={{ alignItems: "center", alignSelf: "stretch" }}>
            <StreakFlame size={56} />
            <Big size={24}>{toast}</Big>
            <Button label="Nice" look="gold" onPress={() => setToast(null)} />
          </Card>
        </Pressable>
      </Modal>

      <Modal visible={!!won} transparent animationType="fade" onRequestClose={() => setWon(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(5,13,34,0.92)", alignItems: "center", justifyContent: "center", padding: 24, gap: 10 }}>
          {won?.look ? <LookSwatch look={won.look} size={140} /> : <PrizeIcon name={prizeArt} size={150} />}
          <Big size={46} color={C.gold}>You won!</Big>
          <Text style={{ fontFamily: F.display, fontSize: 24, color: C.white, textAlign: "center" }}>{won?.label}</Text>
          <Text style={{ fontFamily: F.text, fontSize: 15, color: C.soft, textAlign: "center", maxWidth: 320 }}>
            {won?.type === "boost" ? "Use it here: your card shows first to other players for an hour."
              : won?.type === "shield" ? "It saves your streak if you miss a day (after your grace day)."
              : won?.type === "look" ? "Wear it now. Everyone sees it on your card, in every KOBA app."
              : "Points add up as you check in."}
          </Text>
          <View style={{ alignSelf: "stretch", gap: 10, marginTop: 14 }}>
            {won?.look ? (
              <Button label="Wear it" look="gold" onPress={() => {
                const l = won.look!;
                setWon(null);
                void run(`eq-${l.id}`, () => equipLook(session.token, l.kind, l.id));
              }} />
            ) : null}
            <Button label={won?.look ? "Later" : "Nice"} look={won?.look ? "ghost" : "gold"} onPress={() => setWon(null)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function Stock({ icon, label, value }: { icon: PrizeIconName; label: string; value: number }) {
  return (
    <View style={{ alignItems: "center", flex: 1, gap: 2 }}>
      <PrizeIcon name={icon} size={28} />
      <Text style={{ fontFamily: F.display, color: C.white, fontSize: 18 }}>{value}</Text>
      <Label>{label}</Label>
    </View>
  );
}
