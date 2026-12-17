import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import * as SecureStore from "expo-secure-store";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

/**
 * KOBA's background music, playing on a loop across the whole app (loading screen included).
 * Track: "Fountain of Life" (opening trailer epic music) by Sunixmuz, freesound.org, CC BY. The credit is in MUSIC_CREDIT,
 * shown on the Me screen. On/off is remembered on the phone.
 */
const TRACK = require("../../assets/sounds/fountain-of-life.mp3");
const KEY = "koba.music";
const OLD_MUTE_KEY = "koba.loading.muted";
const VOLUME = 0.45;

export const MUSIC_CREDIT = {
  title: "Fountain of Life",
  artist: "Sunixmuz",
  source: "freesound.org",
  url: "https://freesound.org/s/767845/",
  license: "CC BY",
};

type Music = {
  /** null until the saved choice has been read. */
  on: boolean | null;
  setOn: (on: boolean) => void;
  /** When the music actually started playing (Date.now()), or null. */
  startedAt: number | null;
};

const Ctx = createContext<Music>({ on: null, setOn: () => {}, startedAt: null });

export function MusicProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlayer(TRACK, { downloadFirst: true });
  const status = useAudioPlayerStatus(player);
  const [on, setOnState] = useState<boolean | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const active = useRef(AppState.currentState === "active");

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "mixWithOthers" }).catch(() => {});
    (async () => {
      const saved = await SecureStore.getItemAsync(KEY).catch(() => null);
      if (saved === "on" || saved === "off") return setOnState(saved === "on");
      const oldMuted = await SecureStore.getItemAsync(OLD_MUTE_KEY).catch(() => null);
      setOnState(oldMuted !== "1");
    })();
  }, []);

  // Play while the music is on, the file is loaded and the app is open; pause otherwise.
  const sync = useCallback(() => {
    try {
      if (on && status.isLoaded && active.current) {
        player.loop = true;
        player.volume = VOLUME;
        if (!player.playing) player.play();
        setStartedAt((t) => t ?? Date.now());
      } else if (player.playing) {
        player.pause();
      }
    } catch {}
  }, [on, status.isLoaded, player]);

  useEffect(sync, [sync]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      active.current = s === "active";
      sync();
    });
    return () => sub.remove();
  }, [sync]);

  const setOn = useCallback((next: boolean) => {
    setOnState(next);
    SecureStore.setItemAsync(KEY, next ? "on" : "off").catch(() => {});
  }, []);

  const value = useMemo(() => ({ on, setOn, startedAt }), [on, setOn, startedAt]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMusic() {
  return useContext(Ctx);
}
