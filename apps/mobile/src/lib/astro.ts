// KOBA Astro on the central KOBA account (beta.koba.games /v1/me/astro): check-ins, KOBA Points, free spins and the
// card looks a player wears. The same state the site and Rivals read, so a look won in one app shows in all of them.
import { call } from "./api";

export type LookKind = "frame" | "name" | "ring" | "background" | "decoration" | "effect";
export type Look = {
  id: string;
  kind: LookKind;
  name: string;
  colors: string[];
  /** Comes with the Astro pass. */
  pass?: boolean;
  /** Animated looks: how it moves (drawn by components/astro/AstroFx.tsx). */
  fx?: string;
  /** Unlocked by a check-in streak of this many days. */
  streak?: number;
  /** Unlocked by the 250-point jackpot. */
  jackpot?: boolean;
  /** The themed bundle it belongs to. */
  set?: string;
};
export type LookSet = { id: string; name: string; blurb: string };
/** What a player has on, as colours, plus fx for animated looks. */
export type CardLook = {
  frame?: string[];
  name?: string;
  nameColors?: string[];
  ring?: string[];
  background?: string[];
  decoration?: string[];
  effect?: string[];
  fx?: Partial<Record<LookKind, string>>;
  /** Creator cosmetics (bought on the KOBA site): pictures over the avatar and behind the card. */
  decorationImage?: string;
  backgroundImage?: string;
  /** The Astro pass badge. */
  astro?: true;
};
export type PrizeIcon = "coin" | "boost" | "look" | "star" | "shield" | "gem";
export type Pocket = { label: string; chance: number; icon: PrizeIcon };
export type StreakView = {
  current: number;
  longest: number;
  checkedInToday: boolean;
  usingGraceToday: boolean;
  shieldsNeededToday: number;
  graceAvailable: boolean;
  nextMilestone: number | null;
};
export type Astro = {
  points: number;
  lifetime: number;
  spins: number;
  boosts: number;
  shields: number;
  boostUntil: number | null;
  owned: string[];
  equipped: Partial<Record<LookKind, string>>;
  card: CardLook | null;
  history: { at: number; label: string }[];
  /** Apps whose progress moved into this account, e.g. "rivals". */
  linkedApps?: string[];
  streak: StreakView;
  looks: Look[];
  /** Themed bundles (missing on older servers). */
  sets?: LookSet[];
  wheel: Pocket[];
  /** The Astro pass (bought on the KOBA site). Missing on older servers. */
  pass?: { active: boolean; until: number | null; weeklySpinClaimed: boolean };
};
export type Won = { type: "points" | "boost" | "shield" | "look"; amount?: number; look?: Look; label: string };
export type CheckIn = { counted: boolean; reached: number | null; reward: { points: number; bonus: number; spin: boolean; passSpin?: boolean; doubled?: boolean } | null; astro: Astro };

/** The phone's time zone, so a day is counted on the player's own clock. */
export const TZ = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
})();

export const ASTRO_PATH = `/v1/me/astro?tz=${encodeURIComponent(TZ)}`;

const post = <T,>(token: string, action: string, body: Record<string, unknown> = {}) => call<T>(token, `/v1/me/astro/${action}`, { method: "POST", body: { tz: TZ, ...body } });
export const checkIn = (token: string) => post<CheckIn>(token, "checkin");
export const spinWheel = (token: string) => post<{ index: number; won: Won; astro: Astro }>(token, "spin");
export const equipLook = (token: string, kind: LookKind, id: string | null) => post<{ astro: Astro }>(token, "equip", { kind, id });
export const startBoost = (token: string) => post<{ astro: Astro }>(token, "boost");

export const KIND_LABEL: Record<LookKind, string> = { frame: "Card frames", name: "Name colours", ring: "Avatar rings", background: "Card backgrounds", decoration: "Avatar decorations", effect: "Card effects" };
/** Why a look isn't yours yet. */
export const lockedNote = (l: Look) => (l.pass ? "Astro pass" : l.streak ? `${l.streak}-day streak` : l.jackpot ? "Jackpot" : "Locked");
export const n = (v: number) => v.toLocaleString("en-US");
