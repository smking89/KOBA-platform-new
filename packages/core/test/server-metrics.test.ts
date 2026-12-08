import { describe, expect, it } from "vitest";
import { parseServerInfo } from "../src/server-metrics";

describe("serverinfo", () => {
  it("reads Rust's JSON reply", () => {
    const i = parseServerInfo('{"Hostname":"KOBA 2x","MaxPlayers":100,"Players":12,"Queued":3,"EntityCount":41234,"Framerate":59.8,"Memory":5120,"SaveCreatedTime":"2026-12-04T19:00:00"}');
    expect(i).toMatchObject({ players: 12, maxPlayers: 100, queued: 3, entities: 41234, fps: 59.8, memoryMb: 5120, saveCreated: "2026-12-04T19:00:00" });
  });
  it("reads a Key: value reply and ignores junk", () => {
    expect(parseServerInfo("Players: 7\nEntity Count: 900\nFramerate: 30 fps")).toMatchObject({ players: 7, entities: 900, fps: 30 });
    expect(parseServerInfo("Unknown command")).toMatchObject({ players: undefined, entities: undefined });
  });
});
