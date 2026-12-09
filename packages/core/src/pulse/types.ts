/**
 * KOBA Pulse: the personal discovery feed. Types shared by the engine (pure) and the corpus (database).
 * Ported from the old site's engine (koba-platform-site, src/engine), rebuilt to run on the server over real data.
 */

/** What Pulse can recommend. Live and Astro kinds are reserved: they get candidates once those features ship. */
export type PulseKind = "server" | "listing" | "clan" | "player" | "stream" | "creator" | "drop" | "program" | "campaign";

/** Staff label on a thing. `hold` keeps it out of the feed until reviewed; `drop` removes it. */
export type Visibility = "allow" | "hold" | "drop";

/** What a player might do with a card. The heavy ranker predicts each one separately. */
export type PulseAction = "join_server" | "buy_listing" | "join_clan" | "open" | "challenge" | "watch_stream" | "engage_sponsor";

export const ACTIONS: { id: PulseAction; label: string }[] = [
  { id: "join_server", label: "Join server" },
  { id: "buy_listing", label: "Buy kit" },
  { id: "join_clan", label: "Join clan" },
  { id: "open", label: "Open" },
  { id: "challenge", label: "Challenge" },
  { id: "watch_stream", label: "Watch" },
  { id: "engage_sponsor", label: "Sponsored" },
];

/**
 * How much each action is worth. Committing to play (join, challenge) is worth more than just looking (open),
 * as in the old engine after its 2026-10-19 rebalance. Staff can change these (PulseConfig).
 */
export const DEFAULT_WEIGHTS: Record<PulseAction, number> = {
  join_server: 1.2,
  buy_listing: 1.0,
  join_clan: 1.1,
  open: 0.35,
  challenge: 1.35,
  watch_stream: 1.0,
  engage_sponsor: 0.28,
};

export const APPLICABLE: Record<PulseKind, PulseAction[]> = {
  server: ["join_server", "open"],
  listing: ["buy_listing", "open"],
  clan: ["join_clan", "open"],
  player: ["open", "challenge"],
  stream: ["watch_stream", "open"],
  creator: ["watch_stream", "open"],
  drop: ["watch_stream", "open"],
  program: ["open"],
  campaign: ["engage_sponsor"],
};

export const KIND_LABEL: Record<PulseKind, string> = {
  server: "Server",
  listing: "Kit",
  clan: "Clan",
  player: "Player",
  stream: "Live",
  creator: "Creator",
  drop: "KOBA Drop",
  program: "Streamer program",
  campaign: "Sponsored",
};

/**
 * Playstyle axes, each 0..1, built from real RCE stats (corpus.ts): share of kills that are PvP, share that are PvE,
 * PvP kill/death balance, best kill streak, average kill distance, and how many servers the player plays on.
 */
export const AXES = ["PvP fighters", "PvE grinders", "Hard hitters", "Streak hunters", "Long range", "Server hoppers"] as const;
export const DIM = AXES.length;

/** Below this much activity a player's playstyle leans on the population prior. */
export const PLAYER_ACTIVITY_PRIOR = 8;
/** Below this many players seen, a server's heat leans on the prior. */
export const SERVER_SAMPLE_PRIOR = 12;
export const PRIOR_VECTOR = [0.5, 0.5, 0.45, 0.25, 0.3, 0.3];
export const SCORE_PRIOR = 1000;
export const HEAT_PRIOR = 0.35;

/** One node of the player graph: "p:<gamertag key>", "s:<server id>" or "c:<clan id>". */
export type NodeId = string;

export interface Edge {
  a: NodeId;
  b: NodeId;
  w: number;
}

export interface Viewer {
  /** Discord user id, or "" for a visitor. */
  userId: string;
  /** Graph node of the viewer's main gamertag, if linked. */
  node?: NodeId;
  vector: number[];
  /** Raw activity behind the vector (ranked fights + PvE kills). Thin activity = cold start. */
  activity: number;
  score: number;
  region?: string;
  clanId?: string;
  /** Clanmates' nodes. */
  friends: NodeId[];
  /** Players the viewer fought often in the last 30 days. */
  rivals: NodeId[];
  /** gameId → 0..1 */
  games: Record<string, number>;
  /** Astro member: more boost credits and a lean toward premium sponsors. Always false until Astro ships. */
  astro: boolean;
}

export interface Sponsor {
  brand: string;
  games: string[];
  regions: string[];
  minScore: number;
  premiumLean: boolean;
}

export interface Candidate {
  /** Entity key, e.g. "server:abc". */
  id: string;
  kind: PulseKind;
  title: string;
  detail: string;
  meta: string;
  /** Where the card opens. */
  href?: string;
  gameId?: string;
  region?: string;
  /** This thing's own graph node (servers, clans, players). */
  node?: NodeId;
  /** Player nodes tied to it (people on the server, clan members, the seller). */
  anchors: NodeId[];
  vector: number[];
  /** Minutes since it was new or last active. */
  ageMin: number;
  /** 0..1 activity right now (players online, recent kills, ranking score). */
  heat: number;
  skillCenter?: number;
  verified: boolean;
  /** Discord ids who own it: they never see it in their own feed, and only they may boost it. */
  owners: string[];
  /** Default visibility before any staff override (e.g. hold after reports). */
  visibility: Visibility;
  visibilityNote: string;
  sponsor?: Sponsor;
  /** Players seen, for server cold start. */
  sampleCount?: number;
  coldStart?: boolean;
}

export interface Corpus {
  candidates: Candidate[];
  edges: Edge[];
  /** Playstyle vectors of every player node, for clustering. */
  players: { node: NodeId; vector: number[] }[];
}

export interface PulseInput {
  viewer: Viewer;
  corpus: Corpus;
  query?: string;
  weights?: Partial<Record<PulseAction, number>>;
  /** entity key → its KOBA Boosts: each adds `percent` exposure until `endsAt` (ms). Stacked boosts add up. */
  boosts?: Record<string, { percent: number; endsAt: number }[]>;
  overrides?: Record<string, { visibility: Visibility; note: string }>;
  /** At most 1 boosted card in every N cards of the feed (koba: 5). */
  boostEvery?: number;
  dismissed?: string[];
  nowMs: number;
  limit?: number;
  /** Internal: skip the "where would this be without its boost" re-run. */
  skipShadow?: boolean;
}

export interface SourceHit {
  id: string;
  label: string;
  score: number;
}

export interface ScoredItem {
  candidate: Candidate;
  sources: SourceHit[];
  lightScore: number;
  probs: Record<PulseAction, number>;
  heavyScore: number;
  /** Organic relevance: the order cards are shown in. */
  clickScore: number;
  /** 1 + active boost percent / 100 (1.05 = +5% exposure). 1 = not boosted. */
  boostMultiplier: number;
  /** Exposure weight. A boost scales this, never the click order. */
  distributionScore: number;
  visibility: Visibility;
  visibilityReason: string;
  contributions: { label: string; weight: number }[];
  /** Plain words for "why am I seeing this". */
  why: string;
  queryMatch: number;
  placed: "organic" | "sponsor-slot";
  /** Where a boosted card would sit without its boost (null = not in the feed). */
  shadowRank: number | null;
  rank: number;
}

export interface TraceStage {
  id: string;
  title: string;
  purpose: string;
  entered: number;
  kept: number;
  rows: { id: string; title: string; score: number; kept: boolean; note: string }[];
}

export interface PulseResult {
  clusterName: string;
  coldStart: { active: boolean; confidence: number };
  feed: ScoredItem[];
  held: ScoredItem[];
  dropped: ScoredItem[];
  trace: TraceStage[];
  retrieved: number;
}
