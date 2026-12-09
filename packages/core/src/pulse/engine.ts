/**
 * KOBA Pulse ranking, ported from the old site (koba-platform-site src/engine/pipeline.ts) to run on the server.
 *
 * Stages, each recorded in the trace so staff can see why a card is where it is:
 * 1. Retrieval from five sources: the player graph walk (servers you play on, clanmates, rivals), playstyle groups,
 *    live activity, search, and boosts.
 * 2. Light rank: a cheap linear score that cuts the pool down. Boosts don't help an item past this cut.
 * 3. Heavy rank: the chance of each action (join, buy, challenge...) times what that action is worth. Every
 *    coefficient is written out below, so the model stays readable; it stands in for a trained model later.
 * 4. KOBA Boost: each boost adds 2.5% exposure (5% from a verified account) for 10 minutes, and boosts stack. It never
 *    changes click order. A boosted card the organic cut missed is added to that share of feeds, at most 1 boosted card in every 5;
 *    cut missed are added.
 * 5. Visibility gate: staff allow, hold or drop, separately from score. A high score can't buy eligibility.
 * 6. Diversity (MMR), then one labelled sponsored card in slot 4.
 *
 * Pure: the database side lives in corpus.ts and store.ts.
 */
import { bm25Query, buildBm25, buildClusters, buildGraph, clamp01, cosine, personalizedPageRank, sigmoid, softmax } from "./math";
import type { Candidate, PulseAction, PulseInput, PulseResult, ScoredItem, SourceHit, TraceStage, Viewer, Visibility } from "./types";
import { ACTIONS, APPLICABLE, DEFAULT_WEIGHTS, DIM, HEAT_PRIOR, PLAYER_ACTIVITY_PRIOR, PRIOR_VECTOR, SCORE_PRIOR, SERVER_SAMPLE_PRIOR } from "./types";

interface Features {
  graph: number;
  affinity: number;
  region: number;
  game: number;
  fresh: number;
  heat: number;
  social: number;
  verified: number;
  gap: number;
  rival: number;
  sponsor: number;
  astro: number;
  community: number;
}

const COEF: Record<PulseAction, { bias: number; terms: Partial<Record<keyof Features, number>> }> = {
  join_server: { bias: -2.05, terms: { game: 1.35, region: 1.05, graph: 0.9, affinity: 0.5, heat: 0.45, fresh: 0.35, social: 0.5, verified: 0.28 } },
  buy_listing: { bias: -2.2, terms: { game: 1.1, graph: 0.7, heat: 0.9, fresh: 0.5, verified: 0.4 } },
  join_clan: { bias: -1.45, terms: { affinity: 1.1, region: 0.6, graph: 0.8, game: 0.5, social: 0.35 } },
  open: { bias: -1.25, terms: { graph: 0.85, gap: 1.05, affinity: 0.45, rival: 0.4, fresh: 0.2 } },
  challenge: { bias: -1.7, terms: { gap: 1.45, rival: 1.15, game: 0.6, graph: 0.5 } },
  watch_stream: { bias: -1.6, terms: { game: 1.2, graph: 0.9, heat: 0.6, fresh: 0.6, social: 0.4 } },
  engage_sponsor: { bias: -2.05, terms: { sponsor: 1.55, game: 0.4, astro: 0.4 } },
};

const TERM_LABEL: Record<keyof Features, string> = {
  graph: "Close to you in the player graph",
  affinity: "Matches your playstyle",
  region: "Your region",
  game: "Your game",
  fresh: "New or active",
  heat: "Busy right now",
  social: "Clanmates are here",
  verified: "Verified",
  gap: "Close to your KOBA Score",
  rival: "A rival of yours",
  sponsor: "Sponsor fit",
  astro: "Astro member",
  community: "Players like you",
};

const SOURCE_LABEL: Record<string, string> = {
  graph: "Players you know",
  affinity: "Players like you",
  heat: "Busy right now",
  search: "Your search",
  sponsor: "Sponsored",
  boost: "Boosted",
};

const LIGHT_K = 24;
const GRAPH_K = 10;
const AFFINITY_K = 10;
const HEAT_K = 8;
const SEARCH_K = 8;
const SPONSOR_SLOT = 3; // fourth card

/** Thin data leans on the population prior instead of being trusted (old cold-start.ts). */
export function prepareViewer(v: Viewer): Viewer & { confidence: number; cold: boolean } {
  const confidence = clamp01(v.activity / PLAYER_ACTIVITY_PRIOR);
  if (confidence >= 1) return { ...v, confidence: 1, cold: false };
  const vector = Array.from({ length: DIM }, (_, i) => confidence * (v.vector[i] ?? 0) + (1 - confidence) * PRIOR_VECTOR[i]!);
  return { ...v, vector, score: confidence * v.score + (1 - confidence) * SCORE_PRIOR, confidence, cold: true };
}

export function prepareCandidate(c: Candidate): Candidate {
  if (c.kind !== "server") return { ...c, coldStart: false };
  const samples = c.sampleCount ?? SERVER_SAMPLE_PRIOR;
  const trust = clamp01(samples / SERVER_SAMPLE_PRIOR);
  if (trust >= 1) return { ...c, coldStart: false };
  return { ...c, heat: trust * c.heat + (1 - trust) * HEAT_PRIOR, coldStart: true };
}

function regionMatch(a?: string, b?: string): number {
  if (!a || !b) return 0.4;
  if (a === b) return 1;
  if ((a === "na" && b === "eu") || (a === "eu" && b === "na")) return 0.22;
  if (a === "oce" || b === "oce") return 0.28;
  return 0.14;
}

function gameFit(games: Record<string, number>, gameId?: string): number {
  if (!gameId) return 0.35;
  return games[gameId] ?? 0.04;
}

function sim(a: Candidate, b: Candidate): number {
  let s = 0;
  if (a.kind === b.kind) s += 0.35;
  if (a.gameId && a.gameId === b.gameId) s += 0.5;
  if (a.region && a.region === b.region) s += 0.15;
  return Math.min(1, s);
}

const emptyProbs = (): Record<PulseAction, number> => Object.fromEntries(ACTIONS.map((a) => [a.id, 0])) as Record<PulseAction, number>;

function actionProb(action: PulseAction, f: Features) {
  const spec = COEF[action];
  const parts: { label: string; weight: number }[] = [];
  let z = spec.bias;
  for (const [key, coef] of Object.entries(spec.terms) as [keyof Features, number][]) {
    const weight = coef * (f[key] ?? 0);
    z += weight;
    if (Math.abs(weight) > 0.02) parts.push({ label: TERM_LABEL[key], weight });
  }
  parts.sort((a, b) => b.weight - a.weight);
  return { p: sigmoid(z), parts };
}

function bestAction(c: Candidate, probs: Record<PulseAction, number>, weights: Record<PulseAction, number>): PulseAction {
  let best: PulseAction = APPLICABLE[c.kind][0]!;
  let ev = -1;
  for (const a of APPLICABLE[c.kind]) {
    const v = weights[a] * probs[a];
    if (v > ev) {
      ev = v;
      best = a;
    }
  }
  return best;
}

/** "Why am I seeing this": the strongest source and the two biggest reasons, in plain words. */
function whyText(item: ScoredItem): string {
  if (item.placed === "sponsor-slot") return `Sponsored${item.candidate.sponsor ? ` by ${item.candidate.sponsor.brand}` : ""}. Shown in the sponsored spot, never as a normal card.`;
  const src = item.sources.filter((s) => s.id !== "boost").sort((a, b) => b.score - a.score)[0];
  const reasons = item.contributions.slice(0, 2).map((c) => c.label.toLowerCase());
  const bits = [src ? SOURCE_LABEL[src.id] ?? src.label : "From KOBA"];
  if (reasons.length) bits.push(reasons.join(", "));
  if (item.queryMatch > 0.2) bits.push("matches your search");
  let text = `${bits.join(": ")}.`;
  if (item.boostMultiplier > 1) text += ` Boosted by its owner (+${Math.round((item.boostMultiplier - 1) * 1000) / 10}% exposure), which only gives it more chances to be shown.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function top<T extends { score: number }>(rows: T[], k: number): T[] {
  return rows
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

function stage(id: string, title: string, purpose: string, ranked: { id: string; title: string; score: number }[], kept: Set<string>): TraceStage {
  const rows = ranked
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 16)
    .map((r) => ({ ...r, kept: kept.has(r.id), note: kept.has(r.id) ? "nominated" : "below cutoff" }));
  return { id, title, purpose, entered: ranked.filter((r) => r.score > 0).length, kept: kept.size, rows };
}

export function runPulse(input: PulseInput): PulseResult {
  const viewer = prepareViewer(input.viewer);
  const weights: Record<PulseAction, number> = { ...DEFAULT_WEIGHTS, ...input.weights };
  const limit = input.limit ?? 12;
  const query = (input.query ?? "").trim();
  const dismissed = new Set(input.dismissed ?? []);
  const overrides = input.overrides ?? {};
  const boosts = input.boosts ?? {};

  // Their own things (and their own clan) never show in their own feed.
  const own = (c: Candidate) => (!!viewer.userId && c.owners.includes(viewer.userId)) || (!!viewer.node && c.node === viewer.node) || (!!viewer.clanId && c.id === `clan:${viewer.clanId}`);
  const candidates = input.corpus.candidates.filter((c) => !own(c)).map(prepareCandidate);
  const byId = new Map(candidates.map((c) => [c.id, c]));

  const index = buildBm25(candidates);
  const bm = query ? bm25Query(query, index) : new Map<string, number>();
  const bmMax = Math.max(0, ...bm.values());
  const queryMatchOf = (id: string) => (bmMax > 0 ? (bm.get(id) ?? 0) / bmMax : 0);

  const clusters = buildClusters(input.corpus.players, DIM);
  const membership = softmax(
    clusters.map((c) => cosine(viewer.vector, c.centroid)),
    0.12,
  );
  const home = clusters[membership.indexOf(Math.max(...membership))];

  const ppr = viewer.node ? personalizedPageRank(viewer.node, buildGraph(input.corpus.edges)) : new Map<string, number>();
  let maxPpr = 1e-9;
  for (const c of candidates) for (const n of [c.node, ...c.anchors]) if (n && n !== viewer.node) maxPpr = Math.max(maxPpr, ppr.get(n) ?? 0);
  const friends = new Set(viewer.friends);
  const rivals = new Set(viewer.rivals);

  /** Active boost percent on a thing (stacked boosts add up). */
  const boostPct = (c: Candidate) => (boosts[c.id] ?? []).reduce((sum, b) => (b.endsAt > input.nowMs ? sum + Math.max(0, b.percent) : sum), 0);
  const boosted = (c: Candidate) => boostPct(c) > 0;
  /** Same answer for the same viewer, card and minute, so a refresh doesn't reshuffle. */
  const roll = (id: string) => {
    let h = 2166136261;
    for (const ch of `${viewer.userId ?? "visitor"}|${id}|${Math.floor(input.nowMs / 60_000)}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return (h >>> 0) / 4294967296;
  };

  const featuresFor = (c: Candidate): Features => {
    const nodes = [c.node, ...c.anchors].filter((n): n is string => !!n && n !== viewer.node);
    const graph = nodes.length ? Math.max(...nodes.map((n) => ppr.get(n) ?? 0)) / maxPpr : 0;
    const contentAff = softmax(
      clusters.map((cl) => cosine(c.vector, cl.centroid)),
      0.12,
    );
    let community = 0;
    for (let i = 0; i < clusters.length; i++) community += (membership[i] ?? 0) * (contentAff[i] ?? 0);
    const social = Math.min(1, c.anchors.filter((n) => friends.has(n)).length / 2);
    const rival = nodes.some((n) => rivals.has(n)) ? 1 : 0;
    const gapPeak = c.skillCenter == null ? (rival ? 0.45 : 0.12) : Math.exp(-((Math.abs(viewer.score - c.skillCenter) - 70) ** 2) / (2 * 110 ** 2));
    let sponsor = 0;
    if (c.sponsor) {
      const g = c.sponsor.games.length ? Math.max(...c.sponsor.games.map((id) => gameFit(viewer.games, id))) : 0.55;
      const r = c.sponsor.regions.length ? Math.max(...c.sponsor.regions.map((id) => regionMatch(viewer.region, id))) : 0.55;
      const scoreOk = c.sponsor.minScore <= 0 ? 1 : Math.min(1, viewer.score / c.sponsor.minScore);
      const premium = c.sponsor.premiumLean ? (viewer.astro ? 1 : 0.25) : 0.6;
      sponsor = clamp01((g + r + scoreOk + premium) / 4);
    }
    return {
      graph: clamp01(graph),
      affinity: clamp01(cosine(viewer.vector, c.vector)),
      region: regionMatch(viewer.region, c.region),
      game: gameFit(viewer.games, c.gameId),
      fresh: clamp01(Math.exp(-c.ageMin / (60 * 24 * 3))),
      heat: clamp01(c.heat),
      social,
      verified: c.verified ? 1 : 0,
      gap: clamp01(gapPeak * (0.7 + 0.3 * rival)),
      rival,
      sponsor,
      astro: viewer.astro ? 1 : 0,
      community: clamp01(community),
    };
  };
  const features = new Map(candidates.map((c) => [c.id, featuresFor(c)]));
  const f = (c: Candidate) => features.get(c.id)!;

  // ---- 1. Retrieval
  const pool = new Map<string, { candidate: Candidate; sources: SourceHit[] }>();
  const trace: TraceStage[] = [];
  const take = (id: string, title: string, purpose: string, ranked: { id: string; title: string; score: number }[], k: number) => {
    const rows = top(ranked, k);
    const max = rows[0]?.score || 1;
    for (const r of rows) {
      const cur = pool.get(r.id) ?? { candidate: byId.get(r.id)!, sources: [] };
      cur.sources.push({ id, label: SOURCE_LABEL[id] ?? id, score: r.score / max });
      pool.set(r.id, cur);
    }
    trace.push(stage(id, title, purpose, ranked, new Set(rows.map((r) => r.id))));
  };
  take("graph", "Player graph", "A walk from you over the servers you play on, your clan and the players you fight.", candidates.map((c) => ({ id: c.id, title: c.title, score: f(c).graph * (0.55 + 0.45 * f(c).game) })), GRAPH_K);
  take("affinity", "Playstyle groups", "Players grouped by how they play. This is how a server with nobody you know still gets in.", candidates.map((c) => ({ id: c.id, title: c.title, score: f(c).community })), AFFINITY_K);
  take("heat", "Live activity", "Players online, recent kills and ranking score, fading with time. Busy is not the same as allowed.", candidates.map((c) => ({ id: c.id, title: c.title, score: c.heat * Math.exp(-c.ageMin / (60 * 24)) })), HEAT_K);
  if (query) take("search", "Search", "Text search over titles and descriptions. A search filters the pool instead of nudging it.", candidates.map((c) => ({ id: c.id, title: c.title, score: queryMatchOf(c.id) })), SEARCH_K);
  take("sponsor", "Sponsored", "Sponsored campaigns matched to the player by game, region and score. They can only fill the labelled sponsored spot.", candidates.filter((c) => c.kind === "campaign").map((c) => ({ id: c.id, title: c.title, score: f(c).sponsor })), 3);
  take("boost", "Boosts", "An active boost is its own source, so it is scored even if the organic cut would miss it.", candidates.filter(boosted).map((c) => ({ id: c.id, title: c.title, score: 1 })), 20);

  // ---- 2. Light rank
  const light: { id: string; score: number; organic: number; queryMatch: number }[] = [];
  for (const acc of pool.values()) {
    const c = acc.candidate;
    const qm = queryMatchOf(c.id);
    const isBoosted = boosted(c);
    if (query && qm < 0.08 && !isBoosted) continue;
    const x = f(c);
    const blend = (s: number) => 0.42 * s + 0.16 * x.region + 0.2 * x.game + 0.1 * x.fresh + 0.06 * x.verified + 0.06 * x.heat;
    const organicSources = acc.sources.filter((s) => s.id !== "boost");
    const queryOk = !query || qm >= 0.08;
    light.push({
      id: c.id,
      score: blend(Math.max(...acc.sources.map((s) => s.score))),
      organic: organicSources.length && queryOk ? blend(Math.max(...organicSources.map((s) => s.score))) : -1,
      queryMatch: qm,
    });
  }
  const organicPass = new Set(
    light
      .filter((r) => r.organic >= 0)
      .sort((a, b) => b.organic - a.organic)
      .slice(0, LIGHT_K)
      .map((r) => r.id),
  );
  // Boosted and sponsored items are scored even past the cut; they can only enter through the boost cap or sponsor slot.
  const lightPass = new Set([...organicPass, ...light.filter((r) => boosted(byId.get(r.id)!) || byId.get(r.id)!.kind === "campaign").map((r) => r.id)]);
  trace.push(stage("light", "Light rank", "Cheap linear score. The organic cut ignores boosts; boosted items are scored anyway and can be added later by their exposure share.", light.map((r) => ({ id: r.id, title: byId.get(r.id)!.title, score: r.score })), lightPass));

  // ---- 3. Heavy rank and 4. boost
  const scored: ScoredItem[] = [];
  for (const r of light) {
    if (!lightPass.has(r.id) || dismissed.has(r.id)) continue;
    const c = byId.get(r.id)!;
    const probs = emptyProbs();
    let heavy = 0;
    let contributions: { label: string; weight: number }[] = [];
    let bestEv = -1;
    for (const a of APPLICABLE[c.kind]) {
      const { p, parts } = actionProb(a, f(c));
      probs[a] = p;
      const ev = weights[a] * p;
      heavy += ev;
      if (ev > bestEv) {
        bestEv = ev;
        contributions = parts.slice(0, 4);
      }
    }
    const multiplier = 1 + boostPct(c) / 100;
    const clickScore = heavy * (query ? 0.25 + 1.65 * r.queryMatch : 1);
    const override = overrides[c.id];
    const visibility: Visibility = override?.visibility ?? c.visibility;
    const item: ScoredItem = {
      candidate: c,
      sources: pool.get(c.id)!.sources,
      lightScore: r.score,
      probs,
      heavyScore: heavy,
      clickScore,
      boostMultiplier: multiplier,
      distributionScore: clickScore * multiplier,
      visibility,
      visibilityReason: override ? `Staff: ${override.visibility}${override.note ? `. ${override.note}` : ""}` : c.visibilityNote,
      contributions,
      why: "",
      queryMatch: r.queryMatch,
      placed: "organic",
      shadowRank: null,
      rank: 0,
    };
    item.why = whyText(item);
    scored.push(item);
  }
  scored.sort((a, b) => b.clickScore - a.clickScore);
  trace.push({
    id: "heavy",
    title: "Heavy rank",
    purpose: "Chance of each action times what it is worth: join, buy, join clan, open, challenge, watch, sponsor.",
    entered: scored.length,
    kept: scored.length,
    rows: scored.map((s) => ({ id: s.candidate.id, title: s.candidate.title, score: s.heavyScore, kept: true, note: bestAction(s.candidate, s.probs, weights) })),
  });

  // ---- 5. Visibility gate
  const allow = scored.filter((s) => s.visibility === "allow");
  const held = scored.filter((s) => s.visibility === "hold");
  const dropped = scored.filter((s) => s.visibility === "drop");
  trace.push({
    id: "gate",
    title: "Visibility gate",
    purpose: "Separate from score. Staff allow, hold or drop; reported things are held. A high score can't buy eligibility.",
    entered: scored.length,
    kept: allow.length,
    rows: scored.map((s) => ({ id: s.candidate.id, title: s.candidate.title, score: s.distributionScore, kept: s.visibility === "allow", note: s.visibility })),
  });

  // ---- 6. Diversity, boost cap, sponsor slot
  const organic = mmr(
    allow.filter((s) => organicPass.has(s.candidate.id) && s.candidate.kind !== "campaign"),
    limit,
  );
  const seen = new Set(organic.map((s) => s.candidate.id));
  // At most 1 boosted card in every `boostEvery` (koba: 5), counting boosted cards that made the feed on their own.
  const boostCap = Math.max(0, Math.floor(limit / Math.max(2, input.boostEvery ?? 5)) - organic.filter((s) => s.boostMultiplier > 1).length);
  const reserved = allow
    // +5% exposure = added to about 5 in 100 feeds it would otherwise miss.
    .filter((s) => s.boostMultiplier > 1 && !seen.has(s.candidate.id) && s.candidate.kind !== "campaign" && roll(s.candidate.id) < s.boostMultiplier - 1)
    .sort((a, b) => b.distributionScore - a.distributionScore)
    .slice(0, boostCap);
  const feed = [...organic, ...reserved].sort((a, b) => b.clickScore - a.clickScore);
  trace.push({
    id: "diversity",
    title: "Variety and boost cap",
    purpose: "Picks for variety by organic relevance, then adds boosted cards the organic cut missed to their boost's share of feeds (at most 1 boosted card in every 5), sorted by organic relevance.",
    entered: allow.length,
    kept: feed.length,
    rows: allow.map((s) => ({ id: s.candidate.id, title: s.candidate.title, score: s.clickScore, kept: feed.includes(s), note: feed.includes(s) ? "selected" : "held back" })),
  });

  if (weights.engage_sponsor > 0.05) {
    const campaign = allow
      .filter((s) => s.candidate.kind === "campaign" && s.probs.engage_sponsor >= 0.08)
      .sort((a, b) => b.clickScore - a.clickScore)[0];
    if (campaign) {
      campaign.placed = "sponsor-slot";
      campaign.why = whyText(campaign);
      feed.splice(Math.min(SPONSOR_SLOT, feed.length), 0, campaign);
    }
  }
  feed.forEach((s, i) => (s.rank = i + 1));

  if (!input.skipShadow) {
    for (const s of feed) {
      if (s.boostMultiplier <= 1) continue;
      const rest = { ...boosts };
      delete rest[s.candidate.id];
      const alt = runPulse({ ...input, boosts: rest, skipShadow: true });
      const i = alt.feed.findIndex((x) => x.candidate.id === s.candidate.id);
      s.shadowRank = i >= 0 ? i + 1 : null;
    }
  }

  return {
    clusterName: home?.name ?? "New players",
    coldStart: { active: viewer.cold, confidence: viewer.confidence },
    feed,
    held,
    dropped,
    trace,
    retrieved: pool.size,
  };
}

/** Maximal marginal relevance: relevance (72%) against looking like what's already picked (28%). */
function mmr(items: ScoredItem[], limit: number): ScoredItem[] {
  const pool = items.slice();
  if (!pool.length) return [];
  const max = Math.max(...pool.map((p) => p.clickScore), 1e-6);
  const min = Math.min(...pool.map((p) => p.clickScore), 0);
  const span = Math.max(max - min, 1e-6);
  const selected: ScoredItem[] = [];
  while (selected.length < limit && pool.length) {
    let bi = 0;
    let best = -Infinity;
    pool.forEach((c, i) => {
      let near = 0;
      for (const s of selected) near = Math.max(near, sim(c.candidate, s.candidate));
      const v = 0.72 * ((c.clickScore - min) / span) - 0.28 * near;
      if (v > best) {
        best = v;
        bi = i;
      }
    });
    selected.push(pool.splice(bi, 1)[0]!);
  }
  return selected;
}
