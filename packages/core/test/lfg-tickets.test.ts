import { describe, expect, it } from "vitest";
import { checkLfgPost, cleanLfgSettings } from "../src/lfg";
import { cleanTicketSettings, ticketName } from "../src/tickets";

describe("lfg", () => {
  it("checks title and size", () => {
    expect(checkLfgPost({ title: "  Raid   night ", size: 4 }, 8)).toEqual({ title: "Raid night", note: "", size: 4 });
    expect(() => checkLfgPost({ title: "hi", size: 4 }, 8)).toThrow();
    expect(() => checkLfgPost({ title: "Raid", size: 1 }, 8)).toThrow();
    expect(() => checkLfgPost({ title: "Raid", size: 9 }, 8)).toThrow();
  });
  it("clamps settings and drops bad ids", () => {
    expect(cleanLfgSettings({ enabled: true, channelId: "abc", pingRoleId: "123456", maxSize: 99, expiryHours: 0 })).toEqual({ enabled: true, channelId: null, pingRoleId: "123456", maxSize: 25, expiryHours: 1 });
  });
});

describe("tickets", () => {
  it("names tickets", () => expect(ticketName(42)).toBe("ticket-0042"));
  it("cleans topics, roles and limits", () => {
    const s = cleanTicketSettings({ enabled: true, categoryId: "x", supportRoleIds: ["1234567", "1234567", "bad"], logChannelId: null, topics: [" Help ", "", "Help"], welcome: "", maxOpen: 50 });
    expect(s).toMatchObject({ categoryId: null, supportRoleIds: ["1234567"], topics: ["Help"], maxOpen: 5 });
    expect(s.welcome.length).toBeGreaterThan(0);
  });
});
