import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { LinearGradient } from "expo-linear-gradient";
import * as SecureStore from "expo-secure-store";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, G, Image as SvgImage, LinearGradient as SvgGradient, Mask, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { Background } from "@/components/Background";
import { C, F } from "@/lib/theme";

const WORDMARK = require("../../assets/wordmark.png");
const THEME = require("../../assets/sounds/koba-loading-theme.mp3");
const WORDMARK_RATIO = 257 / 800;
const MUTE_KEY = "koba.loading.muted";

/** Shortest time the screen stays up, so the logo animation always plays out. */
const MIN_MS = 2600;
/** Once the music starts, let it play this long before leaving, so it's actually heard. */
const MUSIC_MS = 3200;
/** If the music hasn't started by now (slow connection to the dev server), stop waiting for it. */
const MUSIC_WAIT_MS = 6000;
const VOLUME = 0.7;
/** If the app still is not ready by now, finish anyway: the bar must never sit stuck. */
const MAX_MS = 9000;

const TIPS = [
  "Link your gamertag once and every KOBA server knows you.",
  "Climb the ranks: every kill, wipe and event counts.",
  "Check Maps to see the next wipe before it drops.",
  "Message your squad straight from the app.",
  "Daily rewards stack. Don't break the streak.",
];

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Light rays: soft wedges that fade out from the centre. */
function Rays({ size, count, color, opacity }: { size: number; count: number; color: string; opacity: number }) {
  const r = size / 2;
  const half = (Math.PI / count) * 0.42;
  const d = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const x1 = r + Math.cos(a - half) * r;
    const y1 = r + Math.sin(a - half) * r;
    const x2 = r + Math.cos(a + half) * r;
    const y2 = r + Math.sin(a + half) * r;
    return `M${r},${r} L${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)} Z`;
  }).join(" ");
  const id = `rayfade-${count}-${color.replace("#", "")}`;
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id} cx={r} cy={r} r={r} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="0.3" stopColor={color} stopOpacity={opacity * 0.45} />
          <Stop offset="0.6" stopColor={color} stopOpacity={opacity * 0.12} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Path d={d} fill={`url(#${id})`} />
    </Svg>
  );
}

/** A four-point sparkle that twinkles on its own timer. */
function Sparkle({ x, y, size, delay }: { x: number; y: number; size: number; delay: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 520, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay(1400),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, delay]);
  const s = size;
  const p = `M${s / 2},0 Q${s * 0.56},${s * 0.44} ${s},${s / 2} Q${s * 0.56},${s * 0.56} ${s / 2},${s} Q${s * 0.44},${s * 0.56} 0,${s / 2} Q${s * 0.44},${s * 0.44} ${s / 2},0 Z`;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: x - s / 2,
        top: y - s / 2,
        opacity: v,
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] }) }],
      }}
    >
      <Svg width={s} height={s}>
        <Path d={p} fill="#ffffff" />
      </Svg>
    </Animated.View>
  );
}

/**
 * KOBA's animated loading screen: turning light rays, a pulsing glow, the wordmark popping in with a
 * shine sweeping across it, twinkles, an original music loop, and a progress bar that always reaches 100%.
 * `ready` is whether the app behind it has finished loading; `onDone` runs once it has faded away.
 */
export function LoadingScreen({ ready, fontsReady, onDone }: { ready: boolean; fontsReady: boolean; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const logoW = Math.min(width * 0.78, 420);
  const logoH = logoW * WORDMARK_RATIO;
  const raySize = Math.max(width, height) * 1.25;

  const spin = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const barSheen = useRef(new Animated.Value(0)).current;
  const bar = useRef(new Animated.Value(0)).current;
  const [pct, setPct] = useState(0);
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  const [muted, setMuted] = useState(false);
  const started = useRef(Date.now());
  const finishing = useRef(false);

  const player = useAudioPlayer(THEME, { downloadFirst: true });
  const status = useAudioPlayerStatus(player);
  const mutedRef = useRef<boolean | null>(null);
  const musicAt = useRef<number | null>(null);

  // Read the saved mute choice, and set the audio mode once.
  useEffect(() => {
    SecureStore.getItemAsync(MUTE_KEY)
      .catch(() => null)
      .then((v) => {
        mutedRef.current = v === "1";
        setMuted(v === "1");
      });
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "mixWithOthers" }).catch(() => {});
  }, []);

  // Music: play as soon as the file has loaded (it streams from the dev server in Expo Go, so this can take a moment).
  useEffect(() => {
    if (!status.isLoaded || muted || mutedRef.current !== false || musicAt.current !== null || finishing.current) return;
    try {
      player.loop = true;
      player.volume = VOLUME;
      player.play();
      musicAt.current = Date.now();
    } catch {}
  }, [status.isLoaded, muted, player]);

  function toggleMute() {
    const next = !muted;
    mutedRef.current = next;
    setMuted(next);
    SecureStore.setItemAsync(MUTE_KEY, next ? "1" : "0").catch(() => {});
    try {
      if (next) player.pause();
      else {
        player.volume = VOLUME;
        player.play();
        if (musicAt.current === null) musicAt.current = Date.now();
      }
    } catch {}
  }

  // Looping effects.
  useEffect(() => {
    const loops = [
      Animated.loop(Animated.timing(spin, { toValue: 1, duration: 24000, easing: Easing.linear, useNativeDriver: true })),
      Animated.loop(
        Animated.sequence([
          Animated.timing(glow, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(glow, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ),
      Animated.loop(
        Animated.sequence([
          Animated.delay(500),
          Animated.timing(shine, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
          Animated.timing(shine, { toValue: 0, duration: 0, useNativeDriver: false }),
          Animated.delay(1300),
        ]),
      ),
      Animated.loop(Animated.timing(barSheen, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: true })),
    ];
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 60, useNativeDriver: true }).start();
    loops.forEach((l) => l.start());
    const tips = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 2600);
    return () => {
      loops.forEach((l) => l.stop());
      clearInterval(tips);
    };
  }, [spin, glow, shine, pop, barSheen]);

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
        mutedRef.current === true || (musicAt.current !== null ? now - musicAt.current >= MUSIC_MS : elapsed >= MUSIC_WAIT_MS);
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

  // Fade the music out with the screen.
  useEffect(() => {
    const id = fade.addListener(({ value }) => {
      try {
        if (!muted) player.volume = VOLUME * value;
      } catch {}
    });
    return () => fade.removeListener(id);
  }, [fade, player, muted]);

  const sparkles = useMemo(
    () => [
      { x: -0.42, y: -0.55, s: 22, d: 300 },
      { x: 0.46, y: -0.4, s: 16, d: 1100 },
      { x: 0.38, y: 0.62, s: 20, d: 1700 },
      { x: -0.3, y: 0.58, s: 14, d: 800 },
      { x: 0.05, y: -0.75, s: 12, d: 2100 },
    ],
    [],
  );

  const spinCw = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const spinCcw = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-240deg"] });
  const glowScale = glow.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.12] });
  const glowOpacity = glow.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0.95] });
  const logoScale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const shineX = shine.interpolate({ inputRange: [0, 1], outputRange: [-logoW * 0.95, logoW * 1.05] });
  const barW = Math.min(width - 56, 420);
  const sheenX = barSheen.interpolate({ inputRange: [0, 1], outputRange: [-80, barW] });
  const fillW = bar.interpolate({ inputRange: [0, 1], outputRange: [0, barW - 6] });
  const font = (f: string) => (fontsReady ? { fontFamily: f } : { fontWeight: "700" as const });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade, zIndex: 50 }]}>
      <Background />

      {/* Rays: a big slow white set and a smaller red set turning the other way. */}
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        <Animated.View style={{ position: "absolute", transform: [{ rotate: spinCw }] }}>
          <Rays size={raySize} count={16} color="#ffffff" opacity={0.22} />
        </Animated.View>
        <Animated.View style={{ position: "absolute", transform: [{ rotate: spinCcw }] }}>
          <Rays size={raySize * 0.7} count={10} color={C.red} opacity={0.24} />
        </Animated.View>
        <Animated.View style={{ position: "absolute", opacity: glowOpacity, transform: [{ scale: glowScale }] }}>
          <Svg width={logoW * 1.5} height={logoW * 1.5}>
            <Defs>
              <RadialGradient id="koba-glow" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#ffffff" stopOpacity={0.5} />
                <Stop offset="0.25" stopColor="#ff4a3d" stopOpacity={0.24} />
                <Stop offset="0.6" stopColor={C.red} stopOpacity={0.12} />
                <Stop offset="1" stopColor={C.red} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#koba-glow)" />
          </Svg>
        </Animated.View>
      </View>

      {/* Wordmark with the shine sweeping through its letters, plus twinkles. */}
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        <Animated.View style={{ width: logoW, height: logoH, opacity: pop, transform: [{ scale: logoScale }] }}>
          <Svg width={logoW} height={logoH}>
            <Defs>
              <SvgGradient id="koba-shine" x1="0" y1="0" x2="1" y2="0.5">
                <Stop offset="0" stopColor="#ffe9e6" stopOpacity={0} />
                <Stop offset="0.2" stopColor="#ffe9e6" stopOpacity={0.06} />
                <Stop offset="0.38" stopColor="#ffd9d4" stopOpacity={0.2} />
                <Stop offset="0.5" stopColor="#ffcfc9" stopOpacity={0.34} />
                <Stop offset="0.62" stopColor="#ffd9d4" stopOpacity={0.2} />
                <Stop offset="0.8" stopColor="#ffe9e6" stopOpacity={0.06} />
                <Stop offset="1" stopColor="#ffe9e6" stopOpacity={0} />
              </SvgGradient>
              <Mask id="koba-letters" x="0" y="0" width={logoW} height={logoH} maskUnits="userSpaceOnUse">
                <SvgImage href={WORDMARK} width={logoW} height={logoH} preserveAspectRatio="xMidYMid meet" />
              </Mask>
            </Defs>
            <SvgImage href={WORDMARK} width={logoW} height={logoH} preserveAspectRatio="xMidYMid meet" />
            <G mask="url(#koba-letters)">
              <AnimatedRect x={shineX} y={0} width={logoW * 0.9} height={logoH} fill="url(#koba-shine)" />
            </G>
          </Svg>
          {sparkles.map((s, i) => (
            <Sparkle key={i} x={logoW / 2 + s.x * logoW} y={logoH / 2 + s.y * logoH * 1.6} size={s.s} delay={s.d} />
          ))}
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
