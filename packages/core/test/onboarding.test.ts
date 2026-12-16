import { describe, expect, it } from "vitest";
import { fillWelcome, fitFont, parseTimeRoles, usedInvite } from "../src/onboarding";

describe("onboarding", () => {
  it("fills welcome tokens and leaves unknown ones", () => {
    expect(fillWelcome("Hi {user} to {server} #{memberCount} by {inviter} {nope}", { userId: "1", username: "a", server: "S", memberCount: 1500, inviterId: "9" })).toBe("Hi <@1> to S #1,500 by <@9> {nope}");
    expect(fillWelcome("{inviter}", { userId: "1", username: "a", server: "S", memberCount: 1 })).toBe("someone");
  });

  it("finds the invite whose uses went up, or the one-use invite that vanished", () => {
    const before = new Map([["a", { uses: 1, inviterId: "u1" }], ["b", { uses: 0, inviterId: "u2" }]]);
    expect(usedInvite(before, new Map([["a", { uses: 2, inviterId: "u1" }], ["b", { uses: 0, inviterId: "u2" }]]))).toEqual({ code: "a", inviterId: "u1" });
    expect(usedInvite(before, new Map([["a", { uses: 1, inviterId: "u1" }]]))).toEqual({ code: "b", inviterId: "u2" });
    expect(usedInvite(before, new Map([["a", { uses: 2, inviterId: "u1" }], ["b", { uses: 1, inviterId: "u2" }]]))).toBeNull();
  });

  it("cleans time roles", () => {
    expect(parseTimeRoles([{ roleId: "123456789012345678", minutes: 10080 }, { roleId: "bad", minutes: 5 }, "x"])).toEqual([{ roleId: "123456789012345678", minutes: 10080 }]);
    expect(parseTimeRoles(null)).toEqual([]);
  });

  it("shrinks long names", () => {
    expect(fitFont("short", 720, 72)).toBe(72);
    expect(fitFont("x".repeat(32), 720, 72)).toBeLessThan(72);
  });
});

describe("where do you play", () => {
  it("lists only answers with a role", async () => {
    const { platformRoles, PLATFORMS } = await import("../src/onboarding");
    expect(PLATFORMS.map((p) => p.label)).toEqual(["Xbox", "PlayStation", "Steam"]);
    expect(platformRoles({ xboxRoleId: "111111", playstationRoleId: null, steamRoleId: "333333" })).toEqual([
      { id: "xbox", label: "Xbox", roleId: "111111" },
      { id: "steam", label: "Steam", roleId: "333333" },
    ]);
  });
});
