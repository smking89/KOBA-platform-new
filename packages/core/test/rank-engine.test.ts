import { describe, expect, it } from "vitest";
import { actorWeight, networkOf, ratingQuality, scoreFrom, wilson, type SignalRow } from "../src/rank-engine";

const now = new Date("2026-12-08T12:00:00Z");
const sig = (kind: string, n: number, o: Partial<SignalRow> = {}): SignalRow[] =>
  Array.from({ length: n }, (_, i) => ({ kind, value: 1, weight: 1, netKey: `net${i}`, actorKey: `a${i}`, createdAt: new Date(now.getTime() - 3600_000 * 2), ...o }));

describe("ranking engine", () => {
  it("prefers many good ratings over a few perfect ones", () => {
    expect(wilson(0, 0)).toBe(0);
    const few = ratingQuality([5, 5, 5]);
    const many = ratingQuality(Array.from({ length: 300 }, (_, i) => (i % 2 ? 5 : 4)));
    expect(many).toBeGreaterThan(few);
  });

  it("counts visitors and new accounts for less", () => {
    expect(actorWeight({ ip: "1.2.3.4" })).toBe(0.3);
    expect(actorWeight({ userId: "u", ip: "x", accountAgeDays: 0 })).toBeCloseTo(0.4);
    expect(actorWeight({ userId: "u", ip: "x", accountAgeDays: 90 })).toBe(1);
    expect(networkOf("81.2.69.160")).toBe("81.2.69.0/24");
    expect(networkOf("2001:db8:abcd:12::1")).toBe("2001:db8:abcd::/48");
  });

  it("ranks purchases above views, and older things lower", () => {
    const created = new Date(now.getTime() - 3600_000 * 3);
    const viewed = scoreFrom("listing", created, sig("view", 100), now);
    const bought = scoreFrom("listing", created, [...sig("view", 20), ...sig("purchase", 5)], now);
    expect(bought.score).toBeGreaterThan(viewed.score);
    const old = scoreFrom("listing", new Date(now.getTime() - 30 * 86_400_000), [...sig("view", 20), ...sig("purchase", 5)].map((s) => ({ ...s, createdAt: new Date(now.getTime() - 29 * 86_400_000) })), now);
    expect(old.score).toBeLessThan(bought.score / 4);
  });

  it("damps a burst from one network and holds reported things", () => {
    const created = new Date(now.getTime() - 3600_000 * 3);
    const spread = scoreFrom("listing", created, sig("click", 40), now);
    const burst = scoreFrom("listing", created, sig("click", 40, { netKey: "same" }), now);
    expect(burst.engagement).toBeLessThan(spread.engagement);
    const reported = scoreFrom("listing", created, [...sig("purchase", 10), ...sig("report", 5)], now);
    expect(reported).toMatchObject({ held: true, score: 0 });
  });
});
