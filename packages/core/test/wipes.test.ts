import { describe, expect, it } from "vitest";
import { agoLabel, parseSaveCreated } from "../src/wipes";
import { MESSAGE_EVENTS, checkMessage, renderEmbed } from "../src/message-catalog";
import { monumentMarkers } from "../src/map-image";

describe("wipe helpers", () => {
  it("reads the console's save time, month first", () => {
    expect(parseSaveCreated("12/08/2026 06:44:17")?.toISOString()).toBe("2026-12-08T06:44:17.000Z");
    expect(parseSaveCreated("25/08/2026 06:44:17")?.toISOString()).toBe("2026-08-25T06:44:17.000Z");
    expect(parseSaveCreated("soon")).toBeNull();
    expect(parseSaveCreated(null)).toBeNull();
  });

  it("says how long ago", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(agoLabel(new Date("2026-12-09T11:59:40Z"), now)).toBe("just now");
    expect(agoLabel(new Date("2026-12-09T11:58:00Z"), now)).toBe("2m ago");
    expect(agoLabel(new Date("2026-12-09T09:00:00Z"), now)).toBe("3h ago");
    expect(agoLabel(new Date("2026-12-05T12:00:00Z"), now)).toBe("4d ago");
  });

  it("the wipe post uses KOBA's map only where it is allowed", () => {
    const wipe = MESSAGE_EVENTS.find((e) => e.key === "wipe.detected")!;
    expect(checkMessage(wipe, wipe.ingame, wipe.embed)).toBeNull();
    expect(renderEmbed(wipe.embed, {}, { wipeMapUrl: "https://x.test/m.png" }).image).toBe("https://x.test/m.png");
    expect(renderEmbed(wipe.embed, {}).image).toBeNull();
    const other = MESSAGE_EVENTS.find((e) => e.key === "event.start")!;
    expect(checkMessage(other, other.ingame, { ...other.embed, image: "wipe-map" })).toMatch(/https/);
  });

  it("draws monument markers without text", () => {
    const svg = monumentMarkers([{ name: "Airfield", x: 10, y: 10, kind: "land" }, { name: "Oil Rig", x: 50, y: 50, kind: "offshore" }, { name: "Cave Small Easy", x: 80, y: 80, kind: "cave" }], 512);
    expect(svg.match(/<circle/g)).toHaveLength(1);
    expect(svg.match(/<path/g)).toHaveLength(2);
    expect(svg).not.toContain("<text");
  });
});
