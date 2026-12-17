import { describe, expect, it } from "vitest";
import { analyticsCsv, hourHeatmap, retention, summarizeSessions, type AnalyticsReport } from "../src/analytics";
import { classifyDeliveryReply, parseGiveCommand } from "../src/delivery-log";
import { giveItemCommand, giveKitCommand } from "../src/delivery";

const t = (h: number) => new Date(Date.UTC(2026, 11, 10, h));

describe("analytics", () => {
  const rows = [
    { key: "a", startedAt: t(1), endedAt: t(2) },
    { key: "a", startedAt: t(3), endedAt: new Date(t(3).getTime() + 30 * 60_000) },
    { key: "b", startedAt: t(4), endedAt: null },
    { key: "c", startedAt: t(-30), endedAt: t(-29) },
  ];
  it("summarizes sessions and caps open ones", () => {
    const s = summarizeSessions(rows, t(0), t(24), t(6));
    expect(s.players).toBe(2);
    expect(s.sessions).toBe(3);
    // 60 + 30 + 120 (open until now) = 210 / 3
    expect(s.avgMinutes).toBe(70);
  });
  it("counts returning players", () => {
    const r = retention([...rows, { key: "c", startedAt: t(5), endedAt: t(6) }], t(-48), t(0), t(24));
    expect(r).toEqual({ returning: 1, percent: 100 });
  });
  it("averages players by weekday and hour", () => {
    const h = hourHeatmap([
      { createdAt: t(1), players: 10 },
      { createdAt: t(1), players: 20 },
      { createdAt: t(2), players: null },
    ]);
    expect(h[t(1).getUTCDay()]![1]).toBe(15);
    expect(h[t(1).getUTCDay()]![2]).toBe(0);
  });
  it("writes CSV", () => {
    const z = { now: 1, before: 0 };
    const csv = analyticsCsv({ players: z, newPlayers: z, sessions: z, avgMinutes: z, hoursPlayed: z, pvpKills: z, pveKills: z, shopSales: z, vipSales: z, vipRevenueCents: z, newLinks: z, tickets: z, retentionPercent: 50, peakOnline: 9, daily: [{ day: "2026-12-10", players: 3, sessions: 4, kills: 5 }] } as unknown as AnalyticsReport);
    expect(csv.split("\n")[0]).toBe("measure,this period,period before");
    expect(csv).toContain("2026-12-10,3,4,5");
  });
});

describe("delivery log", () => {
  it("knows give commands", () => {
    expect(parseGiveCommand(giveItemCommand("Bob Smith", "rifle.ak", 1))).toEqual({ kind: "item", gamertag: "Bob Smith" });
    expect(parseGiveCommand(giveKitCommand("Bob", "vip"))).toEqual({ kind: "kit", gamertag: "Bob" });
    expect(parseGiveCommand('global.say "hi"')).toBeNull();
  });
  it("classifies console replies, never assuming success", () => {
    expect(classifyDeliveryReply("Couldn't find player!")).toBe("failed");
    expect(classifyDeliveryReply("[KITMANAGER] The Kit with the name [x] does not exist!")).toBe("failed");
    expect(classifyDeliveryReply("Command executed.")).toBe("confirmed");
    expect(classifyDeliveryReply("")).toBe("unconfirmed");
    expect(classifyDeliveryReply("something new")).toBe("unconfirmed");
  });
});
