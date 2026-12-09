import { describe, expect, it } from "vitest";
import { checkPoll, checkRoleMenu, drawWinners, parseDuration, roleToggle, splitChoices } from "../src/community";

describe("durations", () => {
  it("reads minutes, hours and days", () => {
    expect(parseDuration("30")).toBe(30 * 60_000);
    expect(parseDuration("2h")).toBe(2 * 3_600_000);
    expect(parseDuration("1d 12h")).toBe(36 * 3_600_000);
    expect(parseDuration("soon")).toBeNull();
  });
});

describe("giveaway draws", () => {
  it("picks different winners and skips past winners", () => {
    const w = drawWinners(["a", "b", "c", "a"], 3, [], () => 0);
    expect(new Set(w).size).toBe(3);
    expect(drawWinners(["a", "b"], 2, ["a"])).toEqual(["b"]);
    expect(drawWinners([], 2)).toEqual([]);
  });
});

describe("polls", () => {
  it("needs 2 to 10 different choices", () => {
    expect(checkPoll({ question: "Best map?", choices: splitChoices("A | B | A") }).choices).toEqual(["A", "B"]);
    expect(() => checkPoll({ question: "Best map?", choices: ["A"] })).toThrow();
    expect(() => checkPoll({ question: "Best map?", choices: "abcdefghijk".split("") })).toThrow();
  });
});

describe("role menus", () => {
  const menu = { roleIds: ["11111", "22222", "33333"], maxPick: 1 };
  it("adds, removes and keeps to the pick limit", () => {
    expect(roleToggle(menu, [], "11111")).toEqual({ add: ["11111"], remove: [] });
    expect(roleToggle(menu, ["11111"], "11111")).toEqual({ add: [], remove: ["11111"] });
    expect(roleToggle(menu, ["11111"], "22222")).toEqual({ add: ["22222"], remove: ["11111"] });
    expect(roleToggle({ ...menu, maxPick: 0 }, ["11111"], "22222")).toEqual({ add: ["22222"], remove: [] });
    expect(roleToggle(menu, [], "99999")).toEqual({ add: [], remove: [] });
  });
  it("cleans menus", () => {
    expect(checkRoleMenu({ name: "Pings", roleIds: ["11111", "bad", "11111"], maxPick: 5 })).toMatchObject({ roleIds: ["11111"], maxPick: 0 });
    expect(() => checkRoleMenu({ name: "Pings", roleIds: [] })).toThrow();
  });
});
