/** Public page avatars and banners. Skipped when TEST_DATABASE_URL is not set. */
import net from "node:net";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

function okClamd(): Promise<net.Server> {
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length >= 4 && buf.subarray(-4).equals(Buffer.alloc(4))) sock.end("stream: OK\0");
    });
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

run("public pages", async () => {
  const { prisma } = await import("../src/db");
  const p = await import("../src/profiles");
  let server: net.Server;
  let n = 0;
  const ctx = () => ({ guildId: null, userId: `pp-user-${++n}`, source: "web" as const, purpose: "test", filename: "pic" });
  const solid = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#203050" } });
  const gif = async (w: number, h: number, frames: number) => {
    const colours = ["#aa2020", "#20aa20", "#2020aa", "#aaaa20"].slice(0, frames);
    const pics = await Promise.all(colours.map((c) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).png().toBuffer()));
    return sharp(pics, { join: { animated: true } }).gif().toBuffer();
  };

  beforeAll(async () => {
    server = await okClamd();
    process.env.CLAMAV_HOST = "127.0.0.1";
    process.env.CLAMAV_PORT = String((server.address() as net.AddressInfo).port);
    await prisma.publicProfile.deleteMany({ where: { ownerKey: { startsWith: "pp-" } } });
  });
  afterAll(() => server.close());

  it("makes one page per owner with a free address", async () => {
    const a = await p.ensureProfile("player", "pp-1", "Koba Tester");
    const again = await p.ensureProfile("player", "pp-1", "Other");
    expect(again.id).toBe(a.id);
    const b = await p.ensureProfile("server", "pp-2", "Koba Tester");
    expect(b.slug).not.toBe(a.slug);
    await expect(p.updateProfile(b.id, { slug: a.slug })).rejects.toThrow(/taken/);
    const saved = await p.updateProfile(a.id, { about: "Hi", socials: { x: "@koba", website: "" } });
    expect(saved.socials).toEqual({ x: "https://x.com/koba" });
  });

  it("redraws a JPEG avatar to a 512 square WebP", async () => {
    const prof = await p.ensureProfile("player", "pp-3", "Jpeg");
    const r = await p.saveProfileMedia(prof.id, "avatar", ctx(), await solid(800, 600).jpeg().toBuffer());
    expect(r).toMatchObject({ width: 512, height: 512, animated: false });
    const row = await prisma.publicProfile.findUniqueOrThrow({ where: { id: prof.id } });
    expect(Buffer.from(row.avatar!).subarray(8, 12).toString()).toBe("WEBP");
  });

  it("keeps an animated GIF animated", async () => {
    const prof = await p.ensureProfile("clan", "pp-4", "Gif clan");
    const r = await p.saveProfileMedia(prof.id, "avatar", ctx(), await gif(200, 200, 3));
    expect(r.animated).toBe(true);
    const row = await prisma.publicProfile.findUniqueOrThrow({ where: { id: prof.id } });
    const meta = await sharp(Buffer.from(row.avatar!), { animated: true }).metadata();
    expect(meta.pages).toBe(3);
    expect(meta.width).toBe(512);
  });

  it("enforces minimum and maximum sizes", async () => {
    const prof = await p.ensureProfile("server", "pp-5", "Sizes");
    await expect(p.saveProfileMedia(prof.id, "avatar", ctx(), await solid(100, 100).png().toBuffer())).rejects.toThrow(/at least 128 x 128/);
    await expect(p.saveProfileMedia(prof.id, "banner", ctx(), await solid(800, 300).png().toBuffer())).rejects.toThrow(/at least 960 x 240/);
    await expect(p.saveProfileMedia(prof.id, "avatar", ctx(), await solid(5000, 200).png().toBuffer())).rejects.toThrow(/at most 4096/);
    const ok = await p.saveProfileMedia(prof.id, "banner", ctx(), await solid(1600, 400).png().toBuffer());
    expect(ok).toMatchObject({ width: 1500, height: 500 });
  });

  it("refuses files that aren't pictures", async () => {
    const prof = await p.ensureProfile("player", "pp-6", "Bad");
    await expect(p.saveProfileMedia(prof.id, "avatar", ctx(), new TextEncoder().encode("MZ not a picture"))).rejects.toThrow(/JPEG, PNG, GIF/);
  });
});
