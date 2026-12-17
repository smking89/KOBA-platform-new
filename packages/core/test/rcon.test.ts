import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer } from "ws";
import { WebRcon } from "../src/rcon";

let wss: WebSocketServer | null = null;
afterEach(() => wss?.close());

function fakeServer(password: string): Promise<{ port: number; received: string[]; pushed: () => void }> {
  return new Promise((resolve) => {
    const received: string[] = [];
    let sock: import("ws").WebSocket | null = null;
    wss = new WebSocketServer({ port: 0 }, () => {
      const port = (wss!.address() as { port: number }).port;
      resolve({
        port,
        received,
        pushed: () => sock?.send(JSON.stringify({ Identifier: -1, Message: "[KILL] A killed B", Type: "Generic" })),
      });
    });
    wss.on("connection", (ws, req) => {
      if (req.url !== `/${encodeURIComponent(password)}`) return ws.close();
      sock = ws;
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        received.push(msg.Message);
        ws.send(JSON.stringify({ Identifier: msg.Identifier, Message: `ok: ${msg.Message}`, Type: "Generic" }));
      });
    });
  });
}

describe("WebRcon", () => {
  it("sends commands and matches replies by identifier", async () => {
    const srv = await fakeServer("p@ss word");
    const pushed: string[] = [];
    const rcon = new WebRcon({ host: "127.0.0.1", port: srv.port, password: "p@ss word", onMessage: (m) => pushed.push(m.Message) });
    const [a, b] = await Promise.all([rcon.send("serverinfo"), rcon.send('inventory.giveto "Koba" rifle.ak 1')]);
    expect(a).toBe("ok: serverinfo");
    expect(b).toBe('ok: inventory.giveto "Koba" rifle.ak 1');
    srv.pushed();
    await new Promise((r) => setTimeout(r, 50));
    expect(pushed).toEqual(["[KILL] A killed B"]);
    rcon.close();
  });

  it("fails cleanly when the server is unreachable", async () => {
    const rcon = new WebRcon({ host: "127.0.0.1", port: 1, password: "x", timeoutMs: 500 });
    await expect(rcon.send("serverinfo")).rejects.toBeTruthy();
  });

  it("sendCollect keeps output the server prints to the console log instead of the reply", async () => {
    // Like some RCE servers: an empty reply, then the real output as a console log line with no identifier.
    await new Promise<void>((resolve) => {
      wss = new WebSocketServer({ port: 0 }, () => resolve());
      wss.on("connection", (ws) =>
        ws.on("message", (raw) => {
          const msg = JSON.parse(raw.toString());
          ws.send(JSON.stringify({ Identifier: msg.Identifier, Message: "", Type: "Generic" }));
          ws.send(JSON.stringify({ Identifier: 0, Message: "12/08/2026 21:40:02:LOG: Name [launch_site_1] Enabled [True]\\nName [airfield_1] Enabled [True]", Type: "Generic" }));
        }),
      );
    });
    const port = (wss!.address() as { port: number }).port;
    const rcon = new WebRcon({ host: "127.0.0.1", port, password: "x" });
    const out = await rcon.sendCollect("zones.listmonumentkillzones", 100);
    expect(out).toContain("Name [launch_site_1] Enabled [True]");
    rcon.close();
  });

  it("sendCollect returns console lines when the reply never comes", async () => {
    await new Promise<void>((resolve) => {
      wss = new WebSocketServer({ port: 0 }, () => resolve());
      wss.on("connection", (ws) => ws.on("message", () => ws.send(JSON.stringify({ Identifier: -1, Message: "server.seed: \"11505\"" }))));
    });
    const port = (wss!.address() as { port: number }).port;
    const rcon = new WebRcon({ host: "127.0.0.1", port, password: "x", timeoutMs: 300 });
    expect(await rcon.sendCollect("server.seed", 50)).toBe('server.seed: "11505"');
    rcon.close();
  });
});
