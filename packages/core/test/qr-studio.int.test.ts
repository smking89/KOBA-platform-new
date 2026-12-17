/** Tracked QR codes against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("qr studio", async () => {
  const { prisma } = await import("../src/db");
  const q = await import("../src/qr-studio");
  const guildId = "g-qr";
  const input = { name: " VIP  poster ", kind: "promo", content: { url: "koba.games/vip", promo: "FREE VIP+" }, design: { fg: "#112233", pattern: "dots" } };

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "QR" } });
  });

  it("saves a tracked code with a short link and a clean design", async () => {
    const row = await q.createQrCode(guildId, "u1", input, null);
    expect(row.slug).toMatch(/^[a-z2-9]{6}$/);
    expect(row.name).toBe("VIP poster");
    expect((row.design as { fg: string; pattern: string }).pattern).toBe("dots");
    expect((row.content as Record<string, string>).url).toBe("koba.games/vip");
  });

  it("refuses plain types and bad links", async () => {
    await expect(q.createQrCode(guildId, "u1", { ...input, kind: "wifi" }, null)).rejects.toThrow(/tracked/);
    await expect(q.createQrCode(guildId, "u1", { ...input, content: { url: "javascript:alert(1)" } }, null)).rejects.toThrow(/http/);
  });

  it("counts scans per day and forwards; paused codes don't", async () => {
    const row = await q.createQrCode(guildId, "u1", input, null);
    const day = new Date("2026-12-17T10:00:00Z");
    expect(await q.recordQrScan(row.slug, day)).toEqual({ kind: "redirect", url: "https://koba.games/vip" });
    await q.recordQrScan(row.slug, day);
    await q.recordQrScan(row.slug, new Date("2026-12-16T23:00:00Z"));
    const after = await prisma.qrCode.findUniqueOrThrow({ where: { id: row.id } });
    expect(after.scans).toBe(3);
    const hist = await q.qrScanHistory(row.id, 3, day);
    expect(hist).toEqual([
      { day: "2026-12-15", count: 0 },
      { day: "2026-12-16", count: 1 },
      { day: "2026-12-17", count: 2 },
    ]);
    await prisma.qrCode.update({ where: { id: row.id }, data: { enabled: false } });
    expect(await q.recordQrScan(row.slug, day)).toBeNull();
    expect(await q.recordQrScan("nope!!")).toBeNull();
  });

  it("changes the target but keeps the short link; coupons open the coupon page", async () => {
    const row = await q.createQrCode(guildId, "u1", { name: "Wipe", kind: "coupon", content: { code: "WIPE20", headline: "20% off" }, design: {} }, null);
    expect(await q.recordQrScan(row.slug)).toMatchObject({ kind: "coupon", code: "WIPE20", url: null });
    const changed = await q.updateQrCode(guildId, row.id, { name: "Wipe", kind: "url", content: { code: "WIPE30", headline: "30% off", url: "koba.games/store" }, design: {} }, undefined);
    expect(changed.slug).toBe(row.slug);
    expect(changed.kind).toBe("coupon"); // the type can't change after printing
    expect(await q.recordQrScan(row.slug)).toMatchObject({ kind: "coupon", code: "WIPE30", url: "https://koba.games/store" });
    await expect(q.updateQrCode("other", row.id, { name: "x", kind: "coupon", content: {}, design: {} }, undefined)).rejects.toThrow(/gone/);
  });
});
