/** Licence keys and partnerships. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("licences and partners", async () => {
  const { prisma } = await import("../src/db");
  const L = await import("../src/licenses");
  const P = await import("../src/partners");
  const A = "900000000000000001";
  const B = "900000000000000002";
  const plan = async (id: string) => (await prisma.guild.findUniqueOrThrow({ where: { id } })).plan;

  beforeEach(async () => {
    await prisma.license.deleteMany({ where: { createdBy: "staff-test" } });
    await prisma.partnership.deleteMany({ where: { OR: [{ fromGuildId: { in: [A, B] } }, { toGuildId: { in: [A, B] } }] } });
    await prisma.partnerSettings.deleteMany({ where: { guildId: { in: [A, B] } } });
    await prisma.guild.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.guild.createMany({ data: [{ id: A, name: "A" }, { id: B, name: "B" }] });
  });

  it("activates, moves, releases, transfers and expires a key", async () => {
    const [key] = await L.createLicenses("staff-test", { tier: "max", days: 30, count: 1 });
    await L.activateLicense(key!.toLowerCase(), "u1", A);
    expect(await plan(A)).toBe("max");
    await expect(L.activateLicense(key!, "u2", B)).rejects.toThrow(/another Discord account/);
    await L.activateLicense(key!, "u1", B);
    expect(await plan(A)).toBe("basic");
    expect(await plan(B)).toBe("max");
    await L.releaseLicense(key!, "u1");
    expect(await plan(B)).toBe("basic");
    await L.activateLicense(key!, "u1", A);
    await L.transferLicense(key!, "u1", "u2");
    expect(await plan(A)).toBe("basic");
    await L.activateLicense(key!, "u2", A);
    expect(await L.expireLicenses(new Date(Date.now() + 31 * 86_400_000))).toBe(1);
    expect(await plan(A)).toBe("basic");
  });

  it("keeps the best licence and stops a revoked one", async () => {
    const [pro] = await L.createLicenses("staff-test", { tier: "pro", days: null, count: 1 });
    const [max] = await L.createLicenses("staff-test", { tier: "max", days: 10, count: 1 });
    await L.activateLicense(pro!, "u1", A);
    await L.activateLicense(max!, "u1", A);
    expect(await plan(A)).toBe("max");
    await L.revokeLicense(max!);
    expect(await plan(A)).toBe("pro");
    expect((await prisma.guild.findUniqueOrThrow({ where: { id: A } })).planLifetime).toBe(true);
  });

  it("requests, accepts and ends a partnership", async () => {
    const base = { fromGuildId: A, toGuildId: B, requesterId: "u1", brand: "Alpha", pitch: "We run a big PvP server", inviteUrl: "https://discord.gg/abc", days: 7, memberCount: 50 };
    await P.savePartnerSettings(B, { open: true, inboxChannelId: null, announceChannelId: null, minMembers: 100, inviteUrl: null });
    await expect(P.requestPartnership(base)).rejects.toThrow(/at least 100/);
    await expect(P.requestPartnership({ ...base, memberCount: 200, inviteUrl: "https://evil.example" })).rejects.toThrow(/invite link/);
    const p = await P.requestPartnership({ ...base, memberCount: 200 });
    await expect(P.requestPartnership({ ...base, memberCount: 200 })).rejects.toThrow(/already/);
    await expect(P.answerPartnership(p.id, A, "u1", true)).rejects.toThrow();
    const a = await P.answerPartnership(p.id, B, "u9", true);
    expect(a.status).toBe("accepted");
    expect(await P.expirePartnerships(new Date(Date.now() + 8 * 86_400_000))).toBe(1);
  });
});
