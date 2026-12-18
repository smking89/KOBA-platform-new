// The KOBA spin wheel (one GIF per landing pocket, plus the still of each), built by scripts/make-wheel.py from koba's
// wheel kit and reward icons (kept privately, not in this repo). Run it again when the wheel's pockets change.
// The pockets match core/src/astro.ts WHEEL, in order.
export const WHEEL_GIFS = [
  require("../../assets/wheel/spin-0.gif"),
  require("../../assets/wheel/spin-1.gif"),
  require("../../assets/wheel/spin-2.gif"),
  require("../../assets/wheel/spin-3.gif"),
  require("../../assets/wheel/spin-4.gif"),
  require("../../assets/wheel/spin-5.gif"),
  require("../../assets/wheel/spin-6.gif"),
  require("../../assets/wheel/spin-7.gif"),
] as const;

export const WHEEL_STILLS = [
  require("../../assets/wheel/spin-0.png"),
  require("../../assets/wheel/spin-1.png"),
  require("../../assets/wheel/spin-2.png"),
  require("../../assets/wheel/spin-3.png"),
  require("../../assets/wheel/spin-4.png"),
  require("../../assets/wheel/spin-5.png"),
  require("../../assets/wheel/spin-6.png"),
  require("../../assets/wheel/spin-7.png"),
] as const;

/** How long the wheel animation runs before it holds its last frame. */
export const WHEEL_GIF_MS = 1740;
