import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Background } from "@/components/Background";
import { useMusic } from "@/lib/music";
import { C, F } from "@/lib/theme";

const WORDMARK = require("../../assets/wordmark.png");
const WORDMARK_RATIO = 257 / 800;

/** Shortest time the screen stays up, so the logo animation always plays out. */
const MIN_MS = 2600;
/** Once the music starts, let it play this long before leaving, so it's actually heard. */
const MUSIC_MS = 2500;
/** If the music hasn't started by now (slow connection to the dev server), stop waiting for it. */
const MUSIC_WAIT_MS = 6000;
/** If the app still is not ready by now, finish anyway: the bar must never sit stuck. */
const MAX_MS = 9000;

const TIPS = [
  "Link your gamertag once and every KOBA server knows you.",
  "Climb the ranks: every kill, wipe and event counts.",
  "Check Maps to see the next wipe before it drops.",
  "Message your squad straight from the app.",
  "Daily rewards stack. Don't break the streak.",
];

const RAYS = require("../../assets/rays.png");

/**
 * KOBA's animated loading screen, with the same shine as the Rivals app: one soft gold sunburst (assets/rays.png,
 * from Rivals' scripts/make-rays.py) turning slowly behind the wordmark, which pops in and floats gently. Plus an
 * original music loop and a progress bar that always reaches 100%.
 * `ready` is whether the app behind it has finished loading; `onDone` runs once it has faded away.
 */
export function LoadingScreen({ ready, fontsReady, onDone }: { ready: boolean; fontsReady: boolean; onDone: () => void }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const logoW = Math.min(width * 0.78, 420);
  const logoH = logoW * WORDMARK_RATIO;
  // Rivals draws its 520px rays behind a 300px wordmark: keep that ratio.
  const raySize = logoW * 1.75;

  const spin = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const barSheen = useRef(new Animated.Value(0)).current;
  const bar = useRef(new Animated.Value(0)).current;
  const [pct, setPct] = useState(0);
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  const started = useRef(Date.now());
  const finishing = useRef(false);

  // The music itself lives in MusicProvider and keeps playing in the app after this screen.
  const music = useMusic();
  const muted = music.on === false;
  const musicRef = useRef(music);
  musicRef.current = music;
  const toggleMute = () => music.setOn(muted);

  // Looping effects.
  useEffect(() => {
    const loops = [
      Animated.loop(Animated.timing(spin, { toValue: 1, duration: 40000, easing: Easing.linear, useNativeDriver: true })),
      Animated.loop(
        Animated.sequence([
          Animated.timing(float, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(float, { toValue: 0, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ),
      Animated.loop(Animated.timing(barSheen, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: true })),
    ];
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }).start();
    loops.forEach((l) => l.start());
    const tips = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 2600);
    return () => {
      loops.forEach((l) => l.stop());
      clearInterval(tips);
    };
  }, [spin, float, pop, barSheen]);

  // Progress: creeps towards 90% while loading, then runs to 100% and fades out once ready.
  const readyRef = useRef(ready);
  readyRef.current = ready;
  useEffect(() => {
    const id = bar.addListener(({ value }) => setPct(Math.round(value * 100)));
    let current = 0;
    const tick = setInterval(() => {
      if (finishing.current) return;
      const elapsed = Date.now() - started.current;
      const now = Date.now();
      const musicDone =
        musicRef.current.on === false ||
        (musicRef.current.startedAt !== null ? now - musicRef.current.startedAt >= MUSIC_MS : elapsed >= MUSIC_WAIT_MS);
      const done = (readyRef.current && elapsed >= MIN_MS && musicDone) || elapsed >= MAX_MS;
      if (done) {
        finishing.current = true;
        clearInterval(tick);
        Animated.sequence([
          Animated.timing(bar, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
          Animated.delay(250),
          Animated.timing(fade, { toValue: 0, duration: 450, easing: Easing.in(Easing.quad), useNativeDriver: false }),
        ]).start(() => onDone());
        return;
      }
      const cap = readyRef.current ? 0.97 : 0.9;
      const target = Math.min(cap, Math.max(current, (elapsed / MIN_MS) * 0.82));
      current = current + (target - current) * 0.35;
      Animated.timing(bar, { toValue: current, duration: 120, easing: Easing.linear, useNativeDriver: false }).start();
    }, 120);
    return () => {
      clearInterval(tick);
      bar.removeListener(id);
    };
  }, [bar, fade, onDone]);

  const spinCw = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const floatY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });
  const logoScale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
  const barW = Math.min(width - 56, 420);
  const sheenX = barSheen.interpolate({ inputRange: [0, 1], outputRange: [-80, barW] });
  const fillW = bar.interpolate({ inputRange: [0, 1], outputRange: [0, barW - 6] });
  const font = (f: string) => (fontsReady ? { fontFamily: f } : { fontWeight: "700" as const });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade, zIndex: 50 }]}>
      <Background />

      {/* Rivals' shine: the gold sunburst turning slowly behind the wordmark, which floats up and down. */}
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        <Animated.Image
          source={RAYS}
          resizeMode="contain"
          style={{ position: "absolute", width: raySize, height: raySize, opacity: 0.7, transform: [{ rotate: spinCw }] }}
        />
        <Animated.View style={{ width: logoW, height: logoH, opacity: pop.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ scale: logoScale }, { translateY: floatY }] }}>
          <Image source={WORDMARK} style={{ width: logoW, height: logoH }} resizeMode="contain" accessibilityLabel="KOBA" />
        </Animated.View>
        <Animated.Text style={[styles.tag, font(F.display), { opacity: pop, marginTop: 26 }]}>RUST CONSOLE. YOUR WAY.</Animated.Text>
      </View>

      <Pressable onPress={toggleMute} hitSlop={12} style={[styles.mute, { top: insets.top + 12 }]} accessibilityLabel={muted ? "Turn music on" : "Turn music off"}>
        <Svg width={20} height={20} viewBox="0 0 24 24">
          <Path d="M4 9h4l5-4v14l-5-4H4z" fill="#ffffff" />
          {muted ? (
            <Path d="M16 9l5 6M21 9l-5 6" stroke="#ffffff" strokeWidth={2.2} strokeLinecap="round" />
          ) : (
            <Path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" fill="none" />
          )}
        </Svg>
      </Pressable>

      {/* Progress bar. */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 28 }]} pointerEvents="none">
        <View style={[styles.track, { width: barW }]}>
          <Animated.View style={[styles.fill, { width: fillW }]}>
            <LinearGradient colors={["#ff5a4f", C.red, C.redDark]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
            <View style={styles.fillGloss} />
            <Animated.View style={[styles.sheen, { transform: [{ translateX: sheenX }, { skewX: "-20deg" }] }]}>
              <LinearGradient colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.55)", "rgba(255,255,255,0)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            </Animated.View>
          </Animated.View>
          <Text style={[styles.pct, font(F.display)]}>{pct}%</Text>
        </View>
        <Text style={[styles.tip, fontsReady ? { fontFamily: F.textMedium } : null]} numberOfLines={2}>
          {TIPS[tip]}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  tag: { color: C.soft, fontSize: 15, letterSpacing: 3, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 6 },
  mute: { position: "absolute", right: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(10,15,38,0.7)", borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  track: { height: 30, borderRadius: 15, padding: 3, backgroundColor: "rgba(5,8,20,0.85)", borderWidth: 2, borderColor: C.line, justifyContent: "center", overflow: "hidden" },
  fill: { height: "100%", borderRadius: 12, overflow: "hidden" },
  fillGloss: { position: "absolute", left: 6, right: 6, top: 3, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.35)" },
  sheen: { position: "absolute", top: -4, bottom: -4, width: 60 },
  pct: { position: "absolute", alignSelf: "center", color: C.white, fontSize: 15, textShadowColor: "rgba(0,0,0,0.7)", textShadowRadius: 4 },
  tip: { color: C.soft, fontSize: 14, marginTop: 14, paddingHorizontal: 32, textAlign: "center", minHeight: 40 },
});
