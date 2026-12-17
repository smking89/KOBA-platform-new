import { describe, expect, it } from "vitest";
import { EMOTES } from "../src/emotes";
import { advanceChallenge, cleanGameName, parseSpawnPlatform, pickChallengeSteps } from "../src/identity";

describe("identity challenge", () => {
  it("picks 3 real Quick Chat messages from 3 different groups", () => {
    for (let i = 0; i < 50; i++) {
      const steps = pickChallengeSteps();
      expect(steps).toHaveLength(3);
      const groups = steps.map((s) => EMOTES.find((e) => e.id === s)?.group);
      expect(groups.every(Boolean)).toBe(true);
      expect(new Set(groups).size).toBe(3);
    }
  });

  it("moves on only with the right next message", () => {
    const s = ["a", "b", "c"];
    expect(advanceChallenge(s, 0, "a")).toBe(1);
    expect(advanceChallenge(s, 1, "b")).toBe(2);
    expect(advanceChallenge(s, 2, "c")).toBe(3);
    expect(advanceChallenge(s, 1, "c")).toBe(0); // out of order resets
    expect(advanceChallenge(s, 2, "a")).toBe(1); // first step restarts
    expect(advanceChallenge(s, 2, "x")).toBe(0);
  });

  it("reads the platform from spawn lines", () => {
    expect(parseSpawnPlatform("Big Bob [SCARLETT] has entered the game")).toEqual({ player: "Big Bob", platform: "xbox" });
    expect(parseSpawnPlatform("PsnGuy [PS4] has entered the game")).toEqual({ player: "PsnGuy", platform: "psn" });
    expect(parseSpawnPlatform("PsnGuy has entered the game")).toEqual({ player: "PsnGuy", platform: "psn" });
    expect(parseSpawnPlatform("[CHAT LOCAL] Bob : hi")).toBeNull();
  });

  it("checks names per platform", () => {
    expect(cleanGameName("xbox", "  Kova  US ")).toBe("Kova US");
    expect(cleanGameName("xbox", "Kova#1234")).toBe("Kova#1234");
    expect(cleanGameName("psn", "Kova_US-1")).toBe("Kova_US-1");
    expect(() => cleanGameName("psn", "Kova US")).toThrow();
    expect(() => cleanGameName("psn", "1abc")).toThrow();
    expect(() => cleanGameName("xbox", "")).toThrow();
  });
});
