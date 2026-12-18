import { describe, expect, it } from "vitest";
import { muteChatCommand, parseRfBroadcasters } from "../src/moderation-commands";

describe("moderation commands", () => {
  it("reads broadcasters in several layouts and skips counts", () => {
    const text = ["Frequency: 4521 Position: (100.5, 20, -300) Range: 50", "freq=17 (1, 2, 3)", "[88] (0, 0, 0)", "3 broadcasters found", "Frequency: 0", "12000 (1, 1, 1)"].join("\n");
    expect(parseRfBroadcasters(text)).toEqual([
      { frequency: 4521, pos: { x: 100.5, y: 20, z: -300 } },
      { frequency: 17, pos: { x: 1, y: 2, z: 3 } },
      { frequency: 88, pos: { x: 0, y: 0, z: 0 } },
    ]);
    expect(parseRfBroadcasters("")).toEqual([]);
  });

  it("quotes gamertags", () => {
    expect(muteChatCommand('Bad "Guy"')).toBe('global.mutechat "Bad Guy"');
  });
});
