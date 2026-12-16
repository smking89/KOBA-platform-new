import WebSocket from "ws";

/**
 * Minimal Rust WebRCON client: ws://host:port/password, JSON messages
 * { Identifier, Message, Name }. Replies carry the same Identifier.
 *
 * Note: written to the standard Rust WebRCON protocol. It still needs a test against a
 * live Rust Console Edition server (G-Portal / Nitrado) before launch.
 */
export interface RconMessage {
  Identifier: number;
  Message: string;
  Type?: string;
  Stacktrace?: string;
}

export interface WebRconOptions {
  host: string;
  port: number;
  password: string;
  timeoutMs?: number;
  /** Called for every console line the server pushes (kills, chat, joins). Used by feeds later. */
  onMessage?: (msg: RconMessage) => void;
  /** Called each time the connection opens (for logs). */
  onOpen?: () => void;
  /** For tests: supply a socket factory. */
  connect?: (url: string) => WebSocket;
}

export class WebRcon {
  private ws: WebSocket | null = null;
  private nextId = 1000;
  private pending = new Map<number, { resolve: (m: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  /** Listeners for console lines that aren't a reply to a command (see sendCollect). */
  private taps = new Set<(msg: string) => void>();
  private opening: Promise<void> | null = null;

  constructor(private readonly opts: WebRconOptions) {}

  get url(): string {
    return `ws://${this.opts.host}:${this.opts.port}/${encodeURIComponent(this.opts.password)}`;
  }

  private open(): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.opening) return this.opening;
    this.opening = new Promise<void>((resolve, reject) => {
      const ws = this.opts.connect ? this.opts.connect(this.url) : new WebSocket(this.url, { handshakeTimeout: 10_000 });
      this.ws = ws;
      ws.once("open", () => {
        this.opening = null;
        this.opts.onOpen?.();
        resolve();
      });
      ws.once("error", (err) => {
        this.opening = null;
        reject(err);
      });
      ws.on("message", (raw) => this.handle(raw.toString()));
      ws.on("close", () => {
        this.ws = null;
        for (const [id, p] of this.pending) {
          clearTimeout(p.timer);
          p.reject(new Error("RCON connection closed"));
          this.pending.delete(id);
        }
      });
    });
    return this.opening;
  }

  private handle(raw: string) {
    let msg: RconMessage;
    try {
      msg = JSON.parse(raw) as RconMessage;
    } catch {
      return;
    }
    const p = this.pending.get(msg.Identifier);
    if (p) {
      clearTimeout(p.timer);
      this.pending.delete(msg.Identifier);
      p.resolve(msg.Message);
    } else {
      for (const tap of this.taps) tap(String(msg.Message ?? ""));
      this.opts.onMessage?.(msg);
    }
  }

  /** Sends one console command and waits for its reply. */
  async send(command: string): Promise<string> {
    await this.open();
    const id = this.nextId++;
    if (this.nextId > 2_000_000_000) this.nextId = 1000;
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`RCON timed out on: ${command.split(" ")[0]}`));
      }, this.opts.timeoutMs ?? 10_000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws!.send(JSON.stringify({ Identifier: id, Message: command, Name: "KOBAbot" }));
    });
  }

  /**
   * Sends a command and returns its reply plus any console lines the server pushes while it answers. Some Rust
   * Console Edition servers print a command's output to the console log (with a "LOG:" prefix) instead of, or as
   * well as, the reply. The reply comes first. Waits `settleMs` after the reply for those lines; with no reply,
   * still returns what the console printed, and only throws when nothing came back at all.
   */
  async sendCollect(command: string, settleMs = 1_500): Promise<string> {
    await this.open();
    const lines: string[] = [];
    const tap = (m: string) => {
      if (m.trim()) lines.push(m);
    };
    this.taps.add(tap);
    try {
      let reply = "";
      try {
        reply = await this.send(command);
        await new Promise((r) => setTimeout(r, settleMs));
      } catch (err) {
        if (!lines.length) throw err;
      }
      return [reply, ...lines].filter((x) => x.trim()).join("\n");
    } finally {
      this.taps.delete(tap);
    }
  }

  private listening = false;
  private retry: NodeJS.Timeout | null = null;

  /**
   * Keeps the connection open so console lines (kills, chat) arrive as they happen, and
   * reconnects after a drop, waiting longer each time (up to 5 minutes).
   */
  listen(onError?: (err: Error) => void) {
    if (this.listening) return;
    this.listening = true;
    let wait = 5_000;
    const attempt = () => {
      this.retry = null;
      if (!this.listening) return;
      this.open()
        .then(() => {
          wait = 5_000;
          this.ws?.once("close", () => {
            if (this.listening) this.retry = setTimeout(attempt, wait);
          });
        })
        .catch((err: Error) => {
          onError?.(err);
          this.retry = setTimeout(attempt, wait);
          wait = Math.min(wait * 2, 300_000);
        });
    };
    attempt();
  }

  close() {
    this.listening = false;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.ws?.close();
    this.ws = null;
  }
}
