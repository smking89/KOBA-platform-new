/**
 * Ported from KOBA's own koba-site-and-bot (kit-rcon.ts, MIT).
 *
 * Temporary WebRCON connections for the public Kit Builder.
 *
 * A visitor without a KOBA account can connect the Kit Builder to their own Rust Console server. A browser on
 * the KOBA site cannot open a plain ws:// game connection itself, so the site holds the connection for the page:
 *
 * - The password is kept only in memory, inside the open socket's URL, and is never written to disk or logged.
 *   The connection closes when the page says it is leaving, after 5 minutes without use, or after an hour.
 * - Only Rust Console kit-manager commands pass (the same check KOBAbot uses), so this is not a general console.
 * - Only public internet addresses are reached: private, loopback, link-local and reserved ranges are refused after DNS,
 *   and the connection goes to the checked IP itself, so a name cannot be re-pointed at an internal host between check
 *   and use. That is also why only plain ws:// is offered: wss:// would have to connect by name.
 * - Each connection belongs to the visitor's IP address, and the number of connections and attempts per address is capped.
 */
import { lookup } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { BlockList, isIP } from "node:net";
import WebSocket from "ws";
import { isKitCommand } from "./kits";

// Node's BlockList parses and compares addresses as numbers, so no spelling of an address (hex groups, "::", IPv4 inside
// IPv6) can slip past a text comparison.
const IPV4_BLOCKED = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) IPV4_BLOCKED.addSubnet(net, bits, "ipv4");
// IPv6: only global unicast (2000::/3) is allowed at all, which already rules out loopback, link-local, unique-local,
// multicast and every IPv4-mapped or IPv4-compatible form. These ranges inside it can still lead somewhere private.
const IPV6_GLOBAL = new BlockList();
IPV6_GLOBAL.addSubnet("2000::", 3, "ipv6");
const IPV6_BLOCKED = new BlockList();
for (const [net, bits] of [
  ["2001::", 32], // Teredo: carries an IPv4 address
  ["2001:2::", 48],
  ["2001:10::", 28],
  ["2001:20::", 28],
  ["2001:db8::", 32],
  ["2002::", 16], // 6to4: carries an IPv4 address
] as const) IPV6_BLOCKED.addSubnet(net, bits, "ipv6");

/** True only for addresses on the public internet. */
export function isPublicAddress(ip: string) {
  const kind = isIP(ip);
  if (kind === 4) return !IPV4_BLOCKED.check(ip, "ipv4");
  if (kind === 6) return IPV6_GLOBAL.check(ip, "ipv6") && !IPV6_BLOCKED.check(ip, "ipv6");
  return false;
}

/** Resolves a host to one public IP, or throws. Used by the claim check too. */
export async function resolvePublicHost(host: string, opts: { allowPrivate?: boolean; lookupImpl?: (host: string) => Promise<{ address: string }[]> } = {}): Promise<string> {
  const name = host.trim().toLowerCase().replace(/^wss?:\/\//, "").replace(/\/.*$/, "");
  if (!name || (!isIP(name) && !HOSTNAME.test(name))) throw new KitRconError("Enter the server's IP address or host name.");
  let addresses: string[];
  try {
    addresses = isIP(name) ? [name] : (await (opts.lookupImpl ?? ((h: string) => lookup(h, { all: true })))(name)).map((e) => e.address);
  } catch {
    throw new KitRconError("That host name could not be found.");
  }
  if (!addresses.length || (!opts.allowPrivate && addresses.some((a) => !isPublicAddress(a)))) throw new KitRconError("That address is not a public game server.");
  return addresses[0]!;
}

export class KitRconError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type Session = {
  socket: any;
  ip: string;
  label: string;
  createdAt: number;
  lastUsed: number;
  nextId: number;
  pending: Map<number, (output: string) => void>;
  recent: number[];
};

type Options = {
  allowPrivate?: boolean;
  WebSocketImpl?: any;
  lookupImpl?: (host: string) => Promise<{ address: string }[]>;
  now?: () => number;
  idleMs?: number;
  lifeMs?: number;
  timeoutMs?: number;
};

const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const MAX_PER_IP = 2;
const MAX_TOTAL = 200;
const ATTEMPTS_PER_WINDOW = 6;
const ATTEMPT_WINDOW_MS = 10 * 60_000;
const COMMANDS_PER_MINUTE = 60;
const CONNECTS_PER_MINUTE = 60; // across every visitor
// Wrong passwords: five from one visitor locks that visitor out of that server; 50 from everyone together locks the server.
// A per-visitor lock keeps a stranger from locking the real owner out with a few bad guesses.
const FAILS_PER_VISITOR_TARGET = 5;
const FAILS_PER_TARGET = 50;

/** IPv6 visitors are counted by their /64 network, which one person usually controls whole. */
export function visitorKey(ip: string) {
  const text = String(ip ?? "").trim().toLowerCase();
  // IPv4 written as IPv6 (::ffff:1.2.3.4 or ::1.2.3.4) is that IPv4 visitor.
  const embedded = text.match(/^(?:::ffff:(?:0:)?|::)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (embedded?.[1] && isIP(embedded[1]) === 4) return embedded[1];
  if (isIP(text) !== 6) return text;
  const hextets = (part: string) => (part ? part.split(":") : []).flatMap((group) =>
    // A trailing dotted IPv4 counts as two groups.
    group.includes(".") ? ["0", "0"] : [group]);
  const [head = "", tail] = text.split("::");
  const front = hextets(head);
  const back = tail === undefined ? [] : hextets(tail);
  const full = tail === undefined ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back];
  return `${full.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export function createKitRcon(options: Options = {}) {
  const WebSocketImpl = options.WebSocketImpl ?? WebSocket;
  const resolveAll = options.lookupImpl ?? ((host: string) => lookup(host, { all: true }));
  const now = options.now ?? (() => Date.now());
  const idleMs = options.idleMs ?? 5 * 60_000;
  const lifeMs = options.lifeMs ?? 60 * 60_000;
  const timeoutMs = options.timeoutMs ?? 8000;
  const sessions = new Map<string, Session>();
  const attempts = new Map<string, number[]>();
  const targetFails = new Map<string, number[]>();
  let globalConnects: number[] = [];

  function close(token: string) {
    const session = sessions.get(token);
    if (!session) return false;
    sessions.delete(token);
    for (const resolve of session.pending.values()) resolve("");
    session.pending.clear();
    try {
      session.socket.close();
    } catch {
      /* already closed */
    }
    return true;
  }

  function sweep() {
    const t = now();
    for (const [token, session] of sessions) if (t - session.lastUsed > idleMs || t - session.createdAt > lifeMs) close(token);
    for (const map of [attempts, targetFails]) {
      for (const [key, list] of map) {
        const fresh = list.filter((at) => t - at < ATTEMPT_WINDOW_MS);
        if (fresh.length) map.set(key, fresh);
        else map.delete(key);
      }
    }
    globalConnects = globalConnects.filter((at) => t - at < 60_000);
  }
  const timer = setInterval(sweep, 30_000);
  (timer as any).unref?.();

  async function connect({ host, port, password, secure }: { host: unknown; port: unknown; password: unknown; secure?: unknown }, rawClientIp: string) {
    sweep();
    const clientIp = visitorKey(rawClientIp);
    const name = String(host ?? "").trim().toLowerCase().replace(/^wss?:\/\//, "").replace(/\/.*$/, "");
    const portNumber = Math.trunc(Number(port));
    const pass = String(password ?? "");
    if (!name || (!isIP(name) && !HOSTNAME.test(name))) throw new KitRconError("Enter the server's IP address or host name.");
    if (!Number.isFinite(portNumber) || portNumber < 1024 || portNumber > 65535) throw new KitRconError("Enter the WebRCON port (1024 to 65535).");
    if (!pass || pass.length > 128 || /[\u0000-\u001f\u007f]/.test(pass)) throw new KitRconError("Enter the WebRCON password.");
    if (secure) throw new KitRconError("Secure (wss) WebRCON is not supported here. Use the server's plain WebRCON port.");
    if (globalConnects.length >= CONNECTS_PER_MINUTE) throw new KitRconError("The Kit Builder is busy. Try again in a minute.", 503);

    const recent = (attempts.get(clientIp) ?? []).filter((at) => now() - at < ATTEMPT_WINDOW_MS);
    if (recent.length >= ATTEMPTS_PER_WINDOW) throw new KitRconError("Too many connection attempts. Wait a few minutes and try again.", 429);
    recent.push(now());
    attempts.set(clientIp, recent);
    if ([...sessions.values()].filter((session) => session.ip === clientIp).length >= MAX_PER_IP) {
      throw new KitRconError("You already have two servers connected. Disconnect one first.", 429);
    }
    if (sessions.size >= MAX_TOTAL) throw new KitRconError("The Kit Builder is busy. Try again in a few minutes.", 503);

    let addresses: string[];
    try {
      addresses = isIP(name) ? [name] : (await resolveAll(name)).map((entry) => entry.address);
    } catch {
      throw new KitRconError("That host name could not be found.");
    }
    if (!addresses.length || (!options.allowPrivate && addresses.some((address) => !isPublicAddress(address)))) {
      throw new KitRconError("That address is not a public game server.");
    }
    const ip = addresses[0]!;
    const targetKey = `${ip}:${portNumber}`;
    const recentFails = (key: string) => (targetFails.get(key) ?? []).filter((at) => now() - at < ATTEMPT_WINDOW_MS).length;
    const pairKey = `${clientIp}|${targetKey}`;
    if (recentFails(pairKey) >= FAILS_PER_VISITOR_TARGET || recentFails(targetKey) >= FAILS_PER_TARGET) {
      throw new KitRconError("Too many failed attempts on that server. Wait 10 minutes and try again.", 429);
    }
    globalConnects.push(now());
    const url = `ws://${isIP(ip) === 6 ? `[${ip}]` : ip}:${portNumber}/${encodeURIComponent(pass)}`;

    const socket = new WebSocketImpl(url);
    const label = `${name}:${portNumber}`;
    const session: Session = { socket, ip: clientIp, label, createdAt: now(), lastUsed: now(), nextId: 100, pending: new Map(), recent: [] };

    // Not every server sends a Welcome frame, so ask for serverinfo and treat the first answer as the handshake.
    const info = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const done = (error: Error | null, value = "") => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (error) {
          for (const key of [targetKey, pairKey]) targetFails.set(key, [...(targetFails.get(key) ?? []), now()]);
          try {
            socket.close();
          } catch {
            /* ignore */
          }
          reject(error);
        } else resolve(value);
      };
      const timeout = setTimeout(() => done(new KitRconError("The server did not answer. Check the address, port and password.", 502)), timeoutMs);
      socket.addEventListener("open", () => socket.send(JSON.stringify({ Identifier: 1, Message: "serverinfo", Name: "WebRcon" })));
      socket.addEventListener("message", (event: any) => {
        let frame: any;
        try {
          frame = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!settled) {
          done(null, String(frame?.Message ?? ""));
          return;
        }
        const id = Number(frame?.Identifier);
        const waiting = session.pending.get(id);
        if (waiting) {
          session.pending.delete(id);
          waiting(String(frame?.Message ?? ""));
        }
      });
      socket.addEventListener("close", () => {
        done(new KitRconError("The server closed the connection. The password may be wrong.", 502));
        for (const [token, entry] of sessions) if (entry === session) close(token);
      });
      socket.addEventListener("error", () => done(new KitRconError("Could not reach the server. Check the address, port and that WebRCON is on.", 502)));
    });

    let hostname = "";
    try {
      hostname = String(JSON.parse(info)?.Hostname ?? "").slice(0, 120);
    } catch {
      hostname = "";
    }
    const token = randomBytes(24).toString("base64url");
    session.ip = clientIp;
    sessions.set(token, session);
    return { token, label, hostname, idleMinutes: Math.round(idleMs / 60_000) };
  }

  async function command(token: unknown, text: unknown, rawClientIp: string) {
    const clientIp = visitorKey(rawClientIp);
    const session = sessions.get(String(token ?? ""));
    if (!session || session.ip !== clientIp) throw new KitRconError("This server connection has ended. Connect again.", 410);
    const cmd = String(text ?? "").trim();
    if (!isKitCommand(cmd)) throw new KitRconError("Only Rust Console kit commands can be sent from the Kit Builder.");
    const t = now();
    session.recent = session.recent.filter((at) => t - at < 60_000);
    if (session.recent.length >= COMMANDS_PER_MINUTE) throw new KitRconError("Too many commands in a minute. Slow down a little.", 429);
    session.recent.push(t);
    session.lastUsed = t;
    const id = (session.nextId += 1);
    const output = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        session.pending.delete(id);
        reject(new KitRconError("The server did not answer that command.", 504));
      }, timeoutMs);
      session.pending.set(id, (value) => {
        clearTimeout(timeout);
        resolve(value);
      });
      try {
        session.socket.send(JSON.stringify({ Identifier: id, Message: cmd, Name: "WebRcon" }));
      } catch {
        clearTimeout(timeout);
        session.pending.delete(id);
        reject(new KitRconError("This server connection has ended. Connect again.", 410));
      }
    });
    return { output: output.slice(0, 20_000) };
  }

  function disconnect(token: unknown, rawClientIp: string) {
    const clientIp = visitorKey(rawClientIp);
    const session = sessions.get(String(token ?? ""));
    if (!session || session.ip !== clientIp) return false;
    return close(String(token));
  }

  return { connect, command, disconnect, sessionsForTests: sessions, sweep };
}
