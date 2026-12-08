/** The upload checks, with a fake clamd. Skipped when TEST_DATABASE_URL is not set. */
import net from "node:net";
import { zipSync, strToU8 } from "fflate";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

// The standard EICAR test string: harmless, but every virus scanner reports it.
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

/** A tiny clamd: reads INSTREAM chunks and says FOUND when it sees the EICAR string. */
function fakeClamd(): Promise<net.Server> {
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      const start = buf.indexOf("zINSTREAM\0");
      if (start < 0) return;
      let off = start + 10;
      const parts: Buffer[] = [];
      while (off + 4 <= buf.length) {
        const len = buf.readUInt32BE(off);
        if (len === 0) {
          const body = Buffer.concat(parts).toString("latin1");
          sock.end(body.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE") ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
          return;
        }
        if (off + 4 + len > buf.length) return;
        parts.push(buf.subarray(off + 4, off + 4 + len));
        off += 4 + len;
      }
    });
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

run("upload checks", async () => {
  const { prisma } = await import("../src/db");
  const { checkUpload, sniffType, zipEntryName } = await import("../src/uploads");
  const guildId = "g-uploads";
  let server: net.Server;
  const ctx = (filename = "f") => ({ guildId, userId: "u1", source: "web" as const, purpose: "test", filename });
  const png = async (w = 64, h = 64) => sharp({ create: { width: w, height: h, channels: 4, background: "#ff0000" } }).png().withMetadata({ exif: { IFD0: { Copyright: "secret" } } }).toBuffer();

  beforeAll(async () => {
    server = await fakeClamd();
    process.env.CLAMAV_HOST = "127.0.0.1";
    process.env.CLAMAV_PORT = String((server.address() as net.AddressInfo).port);
  });
  afterAll(() => server.close());
  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Uploads" } });
  });

  it("knows real file types by their bytes", async () => {
    expect(sniffType(await png())).toBe("png");
    expect(sniffType(strToU8('  {"a":1}'))).toBe("json");
    expect(sniffType(strToU8('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe("svg");
    expect(sniffType(strToU8("MZ\x90\x00 program"))).toBeNull();
    expect(sniffType(strToU8("#!/bin/sh\nrm -rf /"))).toBeNull();
    expect(sniffType(strToU8("<html><script>x</script>"))).toBeNull();
  });

  it("accepts JSON and refuses a renamed program", async () => {
    const ok = await checkUpload(ctx("t.json"), strToU8('{"kind":"kobabot-template"}'), "json");
    expect(ok).toMatchObject({ kind: "json", value: { kind: "kobabot-template" } });
    await expect(checkUpload(ctx("t.json"), strToU8("MZ fake exe"), "json")).rejects.toThrow(/isn't a KOBAbot file/);
  });

  it("refuses a file the scanner flags and logs it to the audit log", async () => {
    await expect(checkUpload(ctx("evil.json"), strToU8(`{"x":"${EICAR.replace(/\\/g, "\\\\")}"}`), "json")).rejects.toThrow(/malware/);
    const audit = await prisma.auditLog.findFirst({ where: { guildId, action: "upload_rejected" } });
    expect(audit?.target).toBe("evil.json");
  });

  it("refuses uploads when the scanner is down", async () => {
    const port = process.env.CLAMAV_PORT;
    process.env.CLAMAV_PORT = "1";
    await expect(checkUpload(ctx(), strToU8("{}"), "json")).rejects.toThrow(/virus scanner isn't running/);
    process.env.CLAMAV_PORT = port;
  });

  it("redraws pictures, which drops hidden metadata and shrinks big ones", async () => {
    const r = await checkUpload(ctx("a.png"), await png(1000, 800), "image");
    if (r.kind !== "image") throw new Error();
    expect([r.width, r.height]).toEqual([512, 410]);
    const meta = await sharp(r.png).metadata();
    expect(meta.exif).toBeUndefined();
  });

  it("draws clean SVGs and refuses ones with scripts or outside links", async () => {
    const good = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/></svg>';
    expect((await checkUpload(ctx("g.svg"), strToU8(good), "image")).kind).toBe("image");
    await expect(checkUpload(ctx(), strToU8('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "image")).rejects.toThrow(/scripts/);
    await expect(checkUpload(ctx(), strToU8('<svg xmlns="http://www.w3.org/2000/svg"><image href="/etc/passwd"/></svg>'), "image")).rejects.toThrow(/link/);
    await expect(checkUpload(ctx(), strToU8('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><svg xmlns="http://www.w3.org/2000/svg"/>'), "image")).rejects.toThrow();
  });

  it("unpacks a zip of badges in natural order, skipping hidden files", async () => {
    const zip = zipSync({ "ranks/rank-10.png": await png(), "ranks/rank-2.png": await png(), "ranks/rank-1.png": await png(), "__MACOSX/._rank-1.png": strToU8("junk"), ".DS_Store": strToU8("x") });
    const r = await checkUpload(ctx("ranks.zip"), zip, "image-zip");
    if (r.kind !== "image-zip") throw new Error();
    expect(r.images.map((i) => i.name)).toEqual(["rank-1.png", "rank-2.png", "rank-10.png"]);
  });

  it("refuses unsafe zips", async () => {
    expect(() => zipEntryName("../../etc/passwd")).toThrow(/leave the folder/);
    expect(() => zipEntryName("/abs.png")).toThrow(/unsafe/);
    await expect(checkUpload(ctx(), zipSync({ "../x.png": await png() }), "image-zip")).rejects.toThrow(/leave the folder/);
    await expect(checkUpload(ctx(), zipSync({ "inner.zip": zipSync({ "a.png": await png() }) }), "image-zip")).rejects.toThrow(/zip inside the zip/);
    await expect(checkUpload(ctx(), zipSync({ "run.exe": strToU8("MZ program") }), "image-zip")).rejects.toThrow(/isn't a PNG/);
    // A real picture with the test virus tacked on: packed, so only the per-file scan can see it.
    const infected = Buffer.concat([await png(), Buffer.from(EICAR)]);
    await expect(checkUpload(ctx(), zipSync({ "eicar.png": infected }, { level: 9 }), "image-zip")).rejects.toThrow(/"eicar.png" contains malware/);
  });

  it("stops a zip bomb early", async () => {
    const bomb = zipSync({ "a.png": new Uint8Array(20 * 1024 * 1024) }, { level: 9 });
    expect(bomb.length).toBeLessThan(100_000);
    await expect(checkUpload(ctx("bomb.zip"), bomb, "image-zip")).rejects.toThrow(/bigger than|zip bomb/);
  });

  it("limits uploads per person per hour", async () => {
    await prisma.uploadLog.createMany({ data: Array.from({ length: 30 }, () => ({ guildId, userId: "u1", source: "web", purpose: "t", filename: "f", size: 1, sha256: "x", accepted: true })) });
    await expect(checkUpload(ctx(), strToU8("{}"), "json")).rejects.toThrow(/a lot of files/);
  });

  it("keeps an owner's game art only after the checks, and shares the coin with duels", async () => {
    const { saveGameAsset, getGameAsset, resetGameAsset } = await import("../src/game-assets");
    const c = { guildId, userId: "u1", source: "web" as const, filename: "heads.png" };
    await saveGameAsset(c, "coinflip", "heads", await png(600, 600));
    const kept = await getGameAsset(guildId, "coinflip", "heads");
    expect(kept && sniffType(kept)).toBe("png");
    expect((await sharp(kept!).metadata()).width).toBeLessThanOrEqual(512);
    expect(await getGameAsset(guildId, "duel", "heads")).toEqual(kept);
    // Infected, unknown part, unknown game: refused and nothing kept.
    const bad = Buffer.concat([await png(), Buffer.from(EICAR)]);
    await expect(saveGameAsset(c, "coinflip", "tails", bad)).rejects.toThrow();
    expect(await getGameAsset(guildId, "coinflip", "tails")).toBeNull();
    await expect(saveGameAsset(c, "coinflip", "rim", await png())).rejects.toThrow();
    await expect(saveGameAsset(c, "nope", "heads", await png())).rejects.toThrow();
    await resetGameAsset(guildId, "coinflip", "heads");
    expect(await getGameAsset(guildId, "coinflip", "heads")).toBeNull();
  });
});
