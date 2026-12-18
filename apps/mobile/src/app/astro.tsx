// KOBA Astro: check in every day, spin the free wheel, and wear the card looks you win.
// Everything lives on the central KOBA account, so it matches the site and the Rivals app.
import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, Text, View, useWindowDimensions } from "react-native";
import { LookSwatch } from "@/components/astro/Looks";
import { PlayerCard } from "@/components/astro/PlayerCard";
import { PrizeIcon, StreakFlame } from "@/components/astro/icons";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { WHEEL_STILLS } from "@/lib/wheel-gifs";
import { SignInCard } from "@/components/SignIn";
import { Big, Button, Card, Label, Loading, Note, P, Screen } from "@/components/ui";
import { ApiFail, useApi } from "@/lib/api";
import { ASTRO_PATH, KIND_LABEL, checkIn, equipLook, lockedNote, n, startBoost, type Astro, type CardLook, type Look, type LookKind, type PrizeIcon as PrizeIconName } from "@/lib/astro";
import { useAuth } from "@/lib/auth";
import { C, F } from "@/lib/theme";
import type { Me } from "@/lib/types";

const KINDS: LookKind[] = ["decoration", "effect", "frame", "ring", "name", "background"];

export default function AstroScreen() {
  const { session, signOut } = useAuth();
  const me = useApi<Me>(session ? "/v1/me" : null);
  const loaded = useApi<Astro>(session ? ASTRO_PATH : null, { every: 60_000 });
  const [astro, setAstro] = useState<Astro | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const size = Math.min(width - 70, 340);
  const tester = useApi<{ tester: boolean }>(session ? "/v1/me/astro/test" : null);

  // Back from Test tools (or another screen): read the account again.
  const reloadAstro = loaded.reload;
  useFocusEffect(useCallback(() => void reloadAstro(), [reloadAstro]));

  // The newest copy wins: polled state (changes made in Rivals or on the site) unless we are mid-spin.
  useEffect(() => {
    if (loaded.data) setAstro(loaded.data);
  }, [loaded.data]);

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


  if (!session) return <Screen title="Astro" back><SignInCard why="Sign in to check in, spin the wheel and wear card looks." /></Screen>;
  if (!astro) return <Screen title="Astro" back>{loaded.error ? <P>{loaded.error}</P> : <Loading />}</Screen>;

  const streak = astro.streak;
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
          <Pressable onPress={() => router.push("/spin")} accessibilityRole="button" accessibilityLabel="Open the free-spin wheel">
            <Image source={WHEEL_STILLS[0]} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="contain" />
          </Pressable>
        </View>
      </View>
      <Button label={astro.spins ? "Spin the wheel" : "Open the wheel"} look="gold" onPress={() => router.push("/spin")} />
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

      {(() => {
        const button = (l: Look) => {
          const owned = astro.owned.includes(l.id);
          const on = astro.equipped[l.kind] === l.id;
          return (
            <Pressable
              key={l.id}
              disabled={!owned || busy !== null}
              onPress={() => run(`eq-${l.id}`, () => equipLook(session.token, l.kind, on ? null : l.id))}
              accessibilityRole="button"
              accessibilityLabel={owned ? `${on ? "Take off" : "Wear"} ${l.name}` : `${l.name}, ${lockedNote(l)}`}
              style={{ alignItems: "center", width: 70, opacity: owned ? 1 : 0.4 }}
            >
              <View style={{ borderRadius: 18, borderWidth: 2, borderColor: on ? C.white : "transparent", padding: 2 }}>
                <LookSwatch look={l} size={58} />
              </View>
              <Text style={{ fontFamily: on ? F.display : F.text, color: on ? C.white : C.muted, fontSize: 11.5, textAlign: "center", marginTop: 4 }} numberOfLines={2}>
                {owned ? l.name : lockedNote(l)}
              </Text>
            </Pressable>
          );
        };
        const sets = (astro.sets ?? []).filter((set) => astro.looks.some((l) => l.set === set.id));
        return (
          <>
            {sets.length ? (
              <Card>
                <Label>Bundles</Label>
                <P muted>Animated sets: an avatar decoration, a card effect and a card background that go together. Win the pieces on the wheel.</P>
                {sets.map((set) => {
                  const pieces = astro.looks.filter((l) => l.set === set.id);
                  const by = (k: LookKind) => pieces.find((l) => l.kind === k);
                  const preview: CardLook = {
                    decoration: by("decoration")?.colors,
                    effect: by("effect")?.colors,
                    background: by("background")?.colors,
                    fx: { decoration: by("decoration")?.fx, effect: by("effect")?.fx, background: by("background")?.fx },
                  };
                  return (
                    <View key={set.id} style={{ gap: 8, marginTop: 8 }}>
                      <PlayerCard me={me.data} look={preview} />
                      <Text style={{ fontFamily: F.display, color: C.white, fontSize: 16 }}>{set.name}</Text>
                      <Text style={{ fontFamily: F.text, color: C.muted, fontSize: 12.5 }}>{set.blurb}</Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{pieces.map(button)}</View>
                    </View>
                  );
                })}
              </Card>
            ) : null}
            {KINDS.map((kind) => {
              const looks = astro.looks.filter((l) => l.kind === kind && !l.set);
              if (!looks.length) return null;
              return (
                <Card key={kind}>
                  <Label>{KIND_LABEL[kind]}</Label>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{looks.map(button)}</View>
                </Card>
              );
            })}
          </>
        );
      })()}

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
