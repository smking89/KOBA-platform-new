import { describe, expect, it } from "vitest";
import { playstyle } from "../src/pulse/corpus";
import { buildGraph, personalizedPageRank } from "../src/pulse/math";
import { prepareViewer, runPulse } from "../src/pulse/engine";
import type { Candidate, Corpus, PulseInput, Viewer } from "../src/pulse/types";
import { PRIOR_VECTOR } from "../src/pulse/types";

const NOW = 1_800_000_000_000;

function cand(id: string, over: Partial<Candidate> = {}): Candidate {
  const [kind] = id.split(":") as [Candidate["kind"]];
  return {
    id,
    kind,
    title: id,
    detail: "",
    meta: "",
    gameId: "rce",
    anchors: [],
    vector: [0.8, 0.2, 0.6, 0.4, 0.3, 0.2],
    ageMin: 60,
    heat: 0.5,
    verified: true,
    owners: [],
    visibility: "allow",
    visibilityNote: "",
    ...over,
  };
}

const viewer: Viewer = {
  userId: "u-me",
  node: "p:me",
  vector: [0.8, 0.2, 0.6, 0.4, 0.3, 0.2],
  activity: 40,
  score: 1200,
  friends: ["p:mate"],
  rivals: ["p:rival"],
  games: { rce: 1 },
  astro: false,
};

function corpus(candidates: Candidate[]): Corpus {
  return {
    candidates,
    edges: [
      { a: "p:me", b: "g:home", w: 1 },
      { a: "p:mate", b: "g:home", w: 1 },
      { a: "p:me", b: "p:rival", w: 1 },
    ],
    players: [
      { node: "p:me", vector: viewer.vector },
      { node: "p:mate", vector: [0.7, 0.3, 0.5, 0.3, 0.2, 0.1] },
      { node: "p:pve", vector: [0.1, 0.9, 0.2, 0.1, 0.1, 0.5] },
    ],
  };
}

const many = () => Array.from({ length: 20 }, (_, i) => cand(`server:s${i}`, { title: `Server ${i}`, heat: 0.2 + i / 40 }));
const run = (over: Partial<PulseInput>) => runPulse({ viewer, corpus: corpus(many()), nowMs: NOW, ...over });

describe("Pulse engine", () => {
  it("ranks the server the viewer's clanmate plays on highly and says why", () => {
    const home = cand("server:home", { node: "g:home", anchors: ["p:mate"], title: "Home server" });
    const r = runPulse({ viewer, corpus: corpus([...many(), home]), nowMs: NOW });
    const card = r.feed.find((s) => s.candidate.id === "server:home");
    expect(card).toBeDefined();
    expect(card!.rank).toBeLessThanOrEqual(3);
    expect(card!.why).toMatch(/players you know/i);
  });

  it("never shows the viewer their own things or their own clan", () => {
    const mine = cand("listing:mine", { owners: ["u-me"] });
    const clan = cand("clan:c1");
    const r = runPulse({ viewer: { ...viewer, clanId: "c1" }, corpus: corpus([...many(), mine, clan]), nowMs: NOW, limit: 30 });
    const ids = r.feed.map((s) => s.candidate.id);
    expect(ids).not.toContain("listing:mine");
    expect(ids).not.toContain("clan:c1");
  });

  it("keeps a held or dropped card out of the feed whatever its score", () => {
    const star = cand("server:star", { heat: 1, node: "g:home", anchors: ["p:mate"] });
    const held = runPulse({ viewer, corpus: corpus([...many(), star]), nowMs: NOW, overrides: { "server:star": { visibility: "hold", note: "checking" } } });
    expect(held.feed.map((s) => s.candidate.id)).not.toContain("server:star");
    expect(held.held.map((s) => s.candidate.id)).toContain("server:star");
    const dropped = runPulse({ viewer, corpus: corpus([...many(), { ...star, visibility: "drop", visibilityNote: "reported" }]), nowMs: NOW });
    expect(dropped.dropped[0]?.visibilityReason).toBe("reported");
  });

  it("a KOBA Boost adds its percent of exposure, stacks, and never changes click order", () => {
    const base = run({});
    const lastId = base.feed.at(-1)!.candidate.id;
    const b = (percent: number, n = 1) => Array.from({ length: n }, () => ({ percent, endsAt: NOW + 60_000 }));
    const one = run({ boosts: { [lastId]: b(5) } });
    const item = one.feed.find((s) => s.candidate.id === lastId)!;
    expect(item.boostMultiplier).toBeCloseTo(1.05);
    expect(item.distributionScore).toBeCloseTo(item.clickScore * 1.05);
    expect(item.rank).toBe(one.feed.length); // same place: click order is organic
    expect(item.why).toMatch(/Boosted.*\+5% exposure/);
    // Three unverified boosts stack to +7.5%.
    expect(run({ boosts: { [lastId]: b(2.5, 3) } }).feed.find((s) => s.candidate.id === lastId)!.boostMultiplier).toBeCloseTo(1.075);
  });

  it("a boosted card the feed missed shows in about its percent of feeds, at most 1 boosted card in every 5", () => {
    const base = run({ limit: 6 });
    const outside = many()
      .map((c) => c.id)
      .filter((id) => !base.feed.some((s) => s.candidate.id === id));
    const id = outside[0]!;
    const shownIn = (percent: number) => {
      let n = 0;
      for (let m = 0; m < 2000; m++) {
        const r = run({ limit: 6, nowMs: NOW + m * 60_000, boosts: { [id]: [{ percent, endsAt: NOW + 10_000 * 60_000 }] } });
        if (r.feed.some((s) => s.candidate.id === id)) n++;
      }
      return n / 2000;
    };
    expect(shownIn(5)).toBeGreaterThan(0.03);
    expect(shownIn(5)).toBeLessThan(0.07);
    expect(shownIn(50)).toBeGreaterThan(0.45);
    const all = Object.fromEntries(outside.slice(0, 6).map((x) => [x, [{ percent: 100, endsAt: NOW + 60_000 }]]));
    expect(run({ limit: 6, boosts: all }).feed.filter((s) => outside.includes(s.candidate.id)).length).toBe(1);
    expect(run({ limit: 4, boosts: all }).feed.filter((s) => outside.includes(s.candidate.id)).length).toBe(0);
    expect(run({ limit: 6, boostEvery: 3, boosts: all }).feed.filter((s) => outside.includes(s.candidate.id)).length).toBe(2);
  });

  it("an expired boost does nothing", () => {
    const id = run({}).feed.at(-1)!.candidate.id;
    expect(run({ boosts: { [id]: [{ percent: 5, endsAt: NOW - 1 }] } }).feed.find((s) => s.candidate.id === id)?.boostMultiplier ?? 1).toBe(1);
  });

  it("puts one labelled sponsored card in slot 4", () => {
    const camp = cand("campaign:x", { sponsor: { brand: "Acme", games: ["rce"], regions: [], minScore: 0, premiumLean: false } });
    const r = runPulse({ viewer, corpus: corpus([...many(), camp]), nowMs: NOW });
    const s = r.feed.find((i) => i.candidate.id === "campaign:x");
    expect(s?.placed).toBe("sponsor-slot");
    expect(s?.rank).toBe(4);
    expect(s?.why).toMatch(/^Sponsored by Acme/);
    expect(r.feed.filter((i) => i.placed === "sponsor-slot")).toHaveLength(1);
  });

  it("drops dismissed cards and filters by search", () => {
    const first = run({}).feed[0]!.candidate.id;
    expect(run({ dismissed: [first] }).feed.map((s) => s.candidate.id)).not.toContain(first);
    const raid = cand("server:raid", { title: "Raid Night", detail: "Weekend raids", heat: 0.1 });
    const q = runPulse({ viewer, corpus: corpus([...many(), raid]), nowMs: NOW, query: "raid" });
    expect(q.feed.map((s) => s.candidate.id)).toEqual(["server:raid"]);
  });

  it("explains every stage in the trace", () => {
    const ids = run({ query: "server" }).trace.map((t) => t.id);
    expect(ids).toEqual(["graph", "affinity", "heat", "search", "sponsor", "boost", "light", "heavy", "gate", "diversity"]);
  });

  it("leans a new player on the prior", () => {
    const fresh = prepareViewer({ ...viewer, activity: 2, vector: [1, 0, 1, 1, 1, 1], score: 1600 });
    expect(fresh.cold).toBe(true);
    expect(fresh.vector[0]).toBeCloseTo(0.25 * 1 + 0.75 * PRIOR_VECTOR[0]!);
    expect(fresh.score).toBeCloseTo(0.25 * 1600 + 0.75 * 1000);
    expect(prepareViewer(viewer).cold).toBe(false);
  });
});

describe("playstyle", () => {
  it("reads real stats into the six axes", () => {
    const v = playstyle({ pvpKills: 30, pvpDeaths: 10, pveKills: 10, bestStreak: 15, avgDistance: 100, servers: 2 });
    expect(v[0]).toBeCloseTo(0.75);
    expect(v[1]).toBeCloseTo(0.25);
    expect(v[2]).toBeCloseTo((30 / 11) / (30 / 11 + 1));
    expect(v[3]).toBe(1);
    expect(v[4]).toBeCloseTo(0.5);
    expect(v[5]).toBeCloseTo(0.5);
  });

  it("uses the prior when there is nothing to read", () => {
    const v = playstyle({ pvpKills: 0, pvpDeaths: 0, pveKills: 0, bestStreak: 0, avgDistance: null, servers: 0 });
    expect(v.slice(0, 3)).toEqual(PRIOR_VECTOR.slice(0, 3));
  });
});

describe("personalised PageRank", () => {
  it("puts more weight on nearer nodes", () => {
    const g = buildGraph([
      { a: "p:me", b: "g:a", w: 1 },
      { a: "g:a", b: "p:x", w: 1 },
      { a: "p:x", b: "g:b", w: 1 },
    ]);
    const r = personalizedPageRank("p:me", g);
    expect(r.get("g:a")!).toBeGreaterThan(r.get("g:b")!);
  });
});
