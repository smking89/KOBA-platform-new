// Sound effects for the free-spin wheel, the same files as the KOBA Rivals app (scripts/make-sounds.py there,
// original sounds). Loaded once up front: on Android a play() sent before a file has loaded is ignored.
import { createAudioPlayer, type AudioPlayer } from "expo-audio";

const SOURCES = {
  spin: require("../../assets/sounds/spin.mp3"),
  tick: require("../../assets/sounds/tick.mp3"),
  win: require("../../assets/sounds/win.mp3"),
  "big-win": require("../../assets/sounds/big-win.mp3"),
};
export type Sfx = keyof typeof SOURCES;
const players: Partial<Record<Sfx, AudioPlayer>> = {};

export function loadSfx() {
  for (const name of Object.keys(SOURCES) as Sfx[]) {
    if (players[name]) continue;
    try {
      const p = createAudioPlayer(SOURCES[name]);
      p.volume = name === "tick" ? 0.5 : 0.8;
      players[name] = p;
    } catch (err) {
      console.warn("[sfx] load", name, err);
    }
  }
}

export function playSfx(name: Sfx) {
  try {
    if (!players[name]) loadSfx();
    const p = players[name];
    if (!p) return;
    if (p.currentTime > 0) p.seekTo(0).catch(() => {});
    p.play();
  } catch (err) {
    console.warn("[sfx] play", name, err);
  }
}
