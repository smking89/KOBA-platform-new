import { describe, expect, it } from "vitest";
import { matchFaq, parseKeywords, statChannelName } from "../src/channel-tools";
import { killfeedChannels } from "../src/killfeed";
import { qrBlockRows, qrMatrix, qrMessage, qrPromoLines, qrSayCommand } from "../src/qr";

describe("stats channels", () => {
  it("fills the numbers in", () => {
    expect(statChannelName("Online: {online}/{max} · {queued} queued", { online: 42, max: 100, queued: 3, server: "Main", status: "online" })).toBe("Online: 42/100 · 3 queued");
    expect(statChannelName("{server} {status}", { online: 0, max: 0, queued: 0, server: "EU", status: "offline" })).toBe("EU Offline");
  });
});

describe("faq", () => {
  const entries = [
    { keywords: ["wipe", "next wipe"], channelIds: [], enabled: true, id: "a" },
    { keywords: ["link"], channelIds: ["c2"], enabled: true, id: "b" },
    { keywords: ["rules"], channelIds: [], enabled: false, id: "c" },
  ];
  it("matches whole words only", () => {
    expect(matchFaq(entries, "When is the WIPE?", "c1")?.id).toBe("a");
    expect(matchFaq(entries, "wiped out", "c1")).toBeNull();
  });
  it("respects channels and the on switch", () => {
    expect(matchFaq(entries, "how do I link", "c1")).toBeNull();
    expect(matchFaq(entries, "how do I link", "c2")?.id).toBe("b");
    expect(matchFaq(entries, "rules?", "c1")).toBeNull();
  });
  it("parses keywords", () => {
    expect(parseKeywords("Wipe, next  wipe | wipe\nx")).toEqual(["wipe", "next wipe"]);
  });
});

describe("killfeed channels", () => {
  it("sends PvE to the PvE channel only", () => {
    expect(killfeedChannels({ channelId: "all", pveChannelId: "pve" }, "srv", true)).toEqual(["pve"]);
  });
  it("sends PvP to the all-servers and the server's own channel once each", () => {
    expect(killfeedChannels({ channelId: "all", pveChannelId: "pve" }, "srv", false)).toEqual(["all", "srv"]);
    expect(killfeedChannels({ channelId: "all" }, "all", false)).toEqual(["all"]);
    expect(killfeedChannels({ channelId: null }, null, false)).toEqual([]);
  });
});

describe("in-game QR", () => {
  it("makes a square code with a quiet zone", () => {
    const m = qrMatrix("https://discord.gg/koba");
    expect(m.length).toBe(m[0]!.length);
    expect(m[0]!.every((x) => !x)).toBe(true);
    const rows = qrBlockRows(m);
    expect(rows.length).toBe(Math.ceil(m.length / 2));
    expect(rows.every((r) => r.length === m.length)).toBe(true);
  });
  it("wraps the code in the tested tags with real newlines and no quotes", () => {
    const msg = qrMessage("https://discord.gg/koba", "JOIN | FREE KITS");
    expect(msg.startsWith("<line-height=55%><mspace=0.52em>")).toBe(true);
    expect(msg.endsWith("</mspace></line-height>")).toBe(true);
    expect(msg).toContain("\n");
    expect(msg).toContain("<color=#FFD700><b>JOIN</b></color>");
    expect(qrSayCommand("https://a.b/c").startsWith('global.say <line-height')).toBe(true);
  });
  it("limits promo lines", () => {
    expect(qrPromoLines("a | b | c | d")).toHaveLength(4);
    expect(() => qrPromoLines("a | b | c | d | e")).toThrow();
    expect(() => qrMatrix("https://" + "x".repeat(100))).toThrow();
  });
});
