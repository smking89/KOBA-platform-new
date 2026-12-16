import { describe, expect, it } from "vitest";
import { featureBlock, parseFeatureRoles } from "../src/features";

describe("feature switches", () => {
  const base = { off: [], roles: {} };

  it("lets everyone in when nothing is set", () => {
    expect(featureBlock(base, "shop", [], false)).toBeNull();
  });

  it("blocks everyone, staff too, when a feature is off", () => {
    const s = { off: ["games" as const], roles: {} };
    expect(featureBlock(s, "games", [], false)).toMatch(/turned off/);
    expect(featureBlock(s, "games", [], true)).toMatch(/turned off/);
  });

  it("role lock: members with the role and staff pass, others don't", () => {
    const s = { off: [], roles: { lfg: ["111111111111111111"] } };
    expect(featureBlock(s, "lfg", ["111111111111111111"], false)).toBeNull();
    expect(featureBlock(s, "lfg", [], true)).toBeNull();
    expect(featureBlock(s, "lfg", ["222222222222222222"], false)).toMatch(/only for <@&111111111111111111>/);
  });

  it("drops unknown features and bad role ids from stored JSON", () => {
    expect(parseFeatureRoles({ shop: ["123456789012345678", "x"], nope: ["123456789012345678"] })).toEqual({ shop: ["123456789012345678"] });
    expect(parseFeatureRoles(null)).toEqual({});
  });
});
