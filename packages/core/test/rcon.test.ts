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
});
