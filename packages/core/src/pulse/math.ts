/** Numeric helpers for Pulse: vectors, BM25 search, playstyle clusters and the personalised PageRank walk. */
import type { Candidate, Edge, NodeId } from "./types";
import { AXES } from "./types";

export function dot(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i]! * b[i]!;
  return s;
}

export function cosine(a: number[], b: number[]): number {
  const d = Math.sqrt(dot(a, a)) * Math.sqrt(dot(b, b));
  return d < 1e-9 ? 0 : dot(a, b) / d;
}

export function sigmoid(z: number): number {
  const x = Math.max(-12, Math.min(12, z));
  return 1 / (1 + Math.exp(-x));
}

export function softmax(values: number[], temperature: number): number[] {
  if (!values.length) return [];
  const t = Math.max(temperature, 1e-4);
  const m = Math.max(...values);
  const exps = values.map((v) => Math.exp((v - m) / t));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

export function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

export function mean(rows: number[][], dim: number): number[] {
  const acc = new Array<number>(dim).fill(0);
  if (!rows.length) return acc;
  for (const row of rows) for (let i = 0; i < dim; i++) acc[i]! += row[i] ?? 0;
  return acc.map((v) => v / rows.length);
}

const STOP = new Set(["the", "and", "for", "with", "this", "that", "from", "into", "your", "you", "are", "was"]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export interface Bm25Index {
  docs: { id: string; tf: Map<string, number>; len: number }[];
  df: Map<string, number>;
  avgdl: number;
  n: number;
}

export function buildBm25(candidates: Candidate[]): Bm25Index {
  const docs = candidates.map((c) => {
    const tokens = tokenize([c.title, c.detail, c.meta, c.kind, c.gameId ?? "", c.region ?? "", c.sponsor?.brand ?? ""].join(" "));
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { id: c.id, tf, len: tokens.length || 1 };
  });
  const df = new Map<string, number>();
  for (const d of docs) for (const term of d.tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  const avgdl = docs.length ? docs.reduce((s, d) => s + d.len, 0) / docs.length : 0;
  return { docs, df, avgdl, n: docs.length };
}

/** BM25 (k1 1.2, b 0.75) of a query against every candidate. Only matching ids are returned. */
export function bm25Query(query: string, index: Bm25Index): Map<string, number> {
  const scores = new Map<string, number>();
  const terms = [...new Set(tokenize(query))];
  if (!terms.length) return scores;
  for (const doc of index.docs) {
    let s = 0;
    for (const term of terms) {
      const tf = doc.tf.get(term) ?? 0;
      if (!tf) continue;
      const df = index.df.get(term) ?? 0;
      const idf = Math.log((index.n - df + 0.5) / (df + 0.5) + 1);
      s += idf * ((tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * doc.len) / (index.avgdl || 1))));
    }
    if (s > 0) scores.set(doc.id, s);
  }
  return scores;
}

export interface Cluster {
  id: string;
  name: string;
  centroid: number[];
  size: number;
}

/**
 * Groups players by playstyle (k-means on cosine, up to 5 groups). Each group is named after its strongest axis, so a
 * player sees "PvP fighters" rather than "cluster 2". Deterministic: seeds are spread through the list, not random.
 */
export function buildClusters(players: { vector: number[] }[], dim: number, k = 5): Cluster[] {
  const n = players.length;
  if (!n) return [];
  const kk = Math.min(k, n);
  let centroids = Array.from({ length: kk }, (_, j) => players[Math.floor((j * n) / kk)]!.vector.slice());
  let assign = new Array<number>(n).fill(0);
  for (let iter = 0; iter < 10; iter++) {
    assign = players.map((p) => {
      let bi = 0;
      let bd = -Infinity;
      centroids.forEach((c, i) => {
        const d = cosine(p.vector, c);
        if (d > bd) {
          bd = d;
          bi = i;
        }
      });
      return bi;
    });
    centroids = centroids.map((c, j) => {
      const members = players.filter((_, i) => assign[i] === j);
      return members.length ? mean(members.map((m) => m.vector), dim) : c;
    });
  }
  const used = new Set<string>();
  return centroids.map((centroid, j) => {
    const size = assign.filter((a) => a === j).length;
    const order = centroid.map((v, i) => ({ i, v })).sort((a, b) => b.v - a.v);
    let name: string = AXES[order[0]!.i] ?? "Players";
    if (used.has(name)) {
      const alt = AXES[order[1]?.i ?? -1];
      name = alt && !used.has(alt) ? alt : `${name} ${j + 1}`;
    }
    used.add(name);
    return { id: `c${j}`, name, centroid, size };
  });
}

/** Adjacency with each node's weights normalised into step probabilities. */
export function buildGraph(edges: Edge[]): Map<NodeId, { to: NodeId; p: number }[]> {
  const raw = new Map<NodeId, Map<NodeId, number>>();
  const bump = (a: NodeId, b: NodeId, w: number) => {
    const m = raw.get(a) ?? new Map<NodeId, number>();
    m.set(b, (m.get(b) ?? 0) + w);
    raw.set(a, m);
  };
  for (const e of edges) {
    if (e.a === e.b || e.w <= 0) continue;
    bump(e.a, e.b, e.w);
    bump(e.b, e.a, e.w);
  }
  const out = new Map<NodeId, { to: NodeId; p: number }[]>();
  for (const [a, m] of raw) {
    let sum = 0;
    for (const w of m.values()) sum += w;
    out.set(a, [...m].map(([to, w]) => ({ to, p: w / sum })));
  }
  return out;
}

/**
 * Personalised PageRank from one node (restart 0.22, 16 steps). The graph joins players to the servers they play on,
 * the clans they're in and the players they fight, so the walk reaches servers and clans directly: no player-to-player
 * pairs are built per server, which keeps it linear in the number of edges.
 */
export function personalizedPageRank(source: NodeId, graph: Map<NodeId, { to: NodeId; p: number }[]>): Map<NodeId, number> {
  const alpha = 0.22;
  let rank = new Map<NodeId, number>([[source, 1]]);
  for (let iter = 0; iter < 16; iter++) {
    const next = new Map<NodeId, number>([[source, alpha]]);
    for (const [n, mass] of rank) {
      const list = graph.get(n);
      if (!list?.length) {
        next.set(source, (next.get(source) ?? 0) + (1 - alpha) * mass);
        continue;
      }
      for (const e of list) next.set(e.to, (next.get(e.to) ?? 0) + (1 - alpha) * mass * e.p);
    }
    rank = next;
  }
  return rank;
}
