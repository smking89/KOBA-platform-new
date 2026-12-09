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
  it("reads the real G-Portal console output (log prefix, escaped line breaks)", () => {
    const real = String.raw`12/08/2026 21:37:36:LOG: {\n "Hostname": "KOBA 3X",\n "MaxPlayers": 100,\n "Players": 0,\n "Queued": 0,\n "Joining": 0,\n "EntityCount": 105683,\n "GameTime": "13.47627",\n "Uptime": 83024,\n "Map": "Procedural Map",\n "Framerate": 23.0,\n "Memory": 1697,\n "Collections": 123,\n "NetworkIn": 0,\n "NetworkOut": 0,\n "Restarting": false,\n "SaveCreatedTime": "12/08/2026 06:44:17"\n}`;
    const want = { hostname: "KOBA 3X", players: 0, maxPlayers: 100, queued: 0, entities: 105683, fps: 23, memoryMb: 1697, saveCreated: "12/08/2026 06:44:17" };
    expect(parseServerInfo(real)).toEqual(want);
    // The same reply over WebRCON, with real line breaks and no prefix.
    expect(parseServerInfo(real.slice(real.indexOf("{")).replace(/\\n/g, "\n"))).toEqual(want);
  });
});
