import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cleanMark, hasPaidPlan, effectivePlan, isOfficialGuild, markBox } from "../src/map-mark";
import { renderMapPng } from "../src/map-image";

describe("map watermark", () => {
  it("sits in the same spot for the same settings", () => {
    expect(markBox(512, 90, 27, "bottom-right")).toEqual({ x: 512 - 90 - 13, y: 512 - 27 - 13, w: 90, h: 27 });
    expect(markBox(512, 90, 27, "top-left")).toEqual({ x: 13, y: 13, w: 90, h: 27 });
  });
  it("keeps owner settings in range", () => {
    expect(cleanMark({ opacity: 5, size: 0, position: "nowhere" })).toEqual({ opacity: 0.8, size: 0.06, position: "bottom-right" });
  });
  it("only paid, active plans get their own mark", () => {
    expect(hasPaidPlan({ id: "g1", plan: "pro", planStatus: "active", planLifetime: false })).toBe(true);
    expect(hasPaidPlan({ id: "g1", plan: "max", planStatus: "canceled", planLifetime: true })).toBe(true);
    expect(hasPaidPlan({ id: "g1", plan: "basic", planStatus: "active", planLifetime: false })).toBe(false);
    expect(hasPaidPlan({ id: "g1", plan: "pro", planStatus: "trialing", planLifetime: false })).toBe(false);
  });
  it("the official KOBA server always has Max, and only that one", () => {
    process.env.KOBA_OFFICIAL_GUILD_ID = "official-1";
    expect(effectivePlan({ id: "official-1", plan: "basic", planStatus: "none", planLifetime: false })).toBe("max");
    expect(effectivePlan({ id: "other", plan: "basic", planStatus: "none", planLifetime: false })).toBe("basic");
    expect(isOfficialGuild("other")).toBe(false);
    delete process.env.KOBA_OFFICIAL_GUILD_ID;
    expect(isOfficialGuild("official-1")).toBe(false);
  });
  it("draws the KOBA mark or an owner's mark", async () => {
    const a = await renderMapPng({ seed: 42, size: 3500, px: 256 });
    const logo = await sharp({ create: { width: 40, height: 20, channels: 4, background: "#ff0000" } }).png().toBuffer();
    const b = await renderMapPng({ seed: 42, size: 3500, px: 256, mark: { png: logo, style: { opacity: 0.5, size: 0.2, position: "top-left" } } });
    expect((await sharp(a.png).metadata()).width).toBe(256);
    expect(a.png.equals(b.png)).toBe(false);
  });
});
