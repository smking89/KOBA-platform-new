import net from "node:net";

/**
 * Talks to clamd (the ClamAV virus scanner) over TCP with its INSTREAM command. The file is sent
 * from memory; it is never written to disk on our side.
 *
 * CLAMAV_HOST / CLAMAV_PORT point at clamd (docker-compose runs one). With no scanner set up,
 * uploads are refused. Only outside production, UPLOAD_SCAN_BYPASS=1 skips the scan for local work.
 */
export type ScanResult = { clean: true } | { clean: false; virus: string };

export class ScannerUnavailable extends Error {}

export function scannerConfig(env = process.env) {
  const host = env.CLAMAV_HOST?.trim();
  const port = Number(env.CLAMAV_PORT ?? 3310);
  const bypass = env.UPLOAD_SCAN_BYPASS === "1" && env.NODE_ENV !== "production";
  return { host, port, bypass };
}

const CHUNK = 64 * 1024;

export function clamScan(data: Uint8Array, opts: { host?: string; port?: number; timeoutMs?: number } = {}): Promise<ScanResult> {
  const cfg = scannerConfig();
  const host = opts.host ?? cfg.host;
  const port = opts.port ?? cfg.port;
  if (!host) {
    if (cfg.bypass) return Promise.resolve({ clean: true });
    return Promise.reject(new ScannerUnavailable("No virus scanner is set up (CLAMAV_HOST)."));
  }
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const chunks: Buffer[] = [];
    let done = false;
    const fail = (e: Error) => {
      if (done) return;
      done = true;
      socket.destroy();
      reject(e instanceof ScannerUnavailable ? e : new ScannerUnavailable(e.message));
    };
    socket.setTimeout(opts.timeoutMs ?? 30_000, () => fail(new Error("Virus scanner timed out.")));
    socket.on("error", fail);
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let off = 0; off < data.length; off += CHUNK) {
        const part = data.subarray(off, Math.min(off + CHUNK, data.length));
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.length);
        socket.write(len);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4)); // zero length ends the stream
    });
    socket.on("data", (d) => chunks.push(d));
    socket.on("end", () => {
      if (done) return;
      done = true;
      const reply = Buffer.concat(chunks).toString("utf8").replace(/\0/g, "").trim();
      // "stream: OK" or "stream: Eicar-Test-Signature FOUND" or "INSTREAM size limit exceeded. ERROR"
      if (/:\s*OK$/.test(reply)) resolve({ clean: true });
      else if (/FOUND$/.test(reply)) resolve({ clean: false, virus: reply.replace(/^.*?:\s*/, "").replace(/\s*FOUND$/, "") });
      else reject(new ScannerUnavailable(`Virus scanner error: ${reply || "no reply"}`));
    });
  });
}
