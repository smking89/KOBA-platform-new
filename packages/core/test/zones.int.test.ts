/** ZORP and ORP against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("zones", async () => {
  const { prisma } = await import("../src/db");
  const z = await import("../src/zones");
  const { recordPresence } = await import("../src/ingame");
  const guildId = "g-zone";
  let serverId = "";
  const t0 = new Date("2026-12-09T12:00:00Z"); // Wednesday
  const at = (min: number) => new Date(t0.getTime() + min * 60_000);

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Zones" } });
    serverId = (await prisma.gameServer.create({ data: { guildId, name: "Main", host: "h", rconPort: 1, rconPasswordEnc: "x" } })).id;
  });

  it("switches ZORP for raid windows and heals after a failed command", async () => {
    await z.saveZorp(serverId, { enabled: true, windows: [{ day: 3, start: "13:00", end: "14:00" }], timeZone: "UTC" });
    const sent: string[] = [];
    await z.zoneTick(serverId, async (c) => sent.push(c), t0);
    expect(sent[0]).toContain("createcustomzone");
    expect((await prisma.zorpSetting.findUniqueOrThrow({ where: { serverId } })).state).toBe("protected");
    sent.length = 0;
    await expect(z.zoneTick(serverId, async () => Promise.reject(new Error("down")), at(70))).rejects.toThrow("down");
    expect((await prisma.zorpSetting.findUniqueOrThrow({ where: { serverId } })).state).toBe("protected");
    await z.zoneTick(serverId, async (c) => sent.push(c), at(70));
    expect(sent).toEqual(['zones.editcustomzone "KOBA-ZORP" enabled 0']);
    const keys = (await prisma.messageOutbox.findMany({ where: { guildId }, orderBy: { createdAt: "asc" } })).map((m) => m.key);
    expect(keys).toEqual(["zorp.on", "zorp.raidStart"]);
  });

  it("protects an ORP only after the delay and once every member is offline", async () => {
    await prisma.orpSetting.create({ data: { serverId, enabled: true, delayMinutes: 10, offlineMinutes: 15, maxMembers: 2 } });
    await expect(z.createOrp({ serverId, ownerTag: "Bob", members: ["a", "b"], x: 0, z: 0, now: t0 })).rejects.toThrow(/at most 2/);
    await expect(z.createOrp({ serverId, ownerTag: "Bob", members: [], x: 9999, z: 0, now: t0 })).rejects.toThrow(/on the map/);
    const zone = await z.createOrp({ serverId, ownerTag: "Bob", members: ["Alice"], x: 100, z: 200, now: t0 });
    await expect(z.createOrp({ serverId, ownerTag: "Alice", members: [], x: 500, z: 500, now: t0 })).rejects.toThrow(/already has 1/);
    await expect(z.createOrp({ serverId, ownerTag: "Carl", members: [], x: 120, z: 210, now: t0 })).rejects.toThrow(/too close/);
    await recordPresence(serverId, "Bob", true, t0);
    const sent: string[] = [];
    const send = async (c: string) => void sent.push(c);
    await z.zoneTick(serverId, send, at(1));
    expect(sent[0]).toContain('createcustomzone "ORP-');
    expect((await prisma.orpZone.findUniqueOrThrow({ where: { id: zone.id } })).state).toBe("pending");
    await z.zoneTick(serverId, send, at(11));
    expect((await prisma.orpZone.findUniqueOrThrow({ where: { id: zone.id } })).state).toBe("unprotected");
    await recordPresence(serverId, "Bob", false, at(20));
    await z.zoneTick(serverId, send, at(30));
    expect((await prisma.orpZone.findUniqueOrThrow({ where: { id: zone.id } })).state).toBe("unprotected");
    sent.length = 0;
    await z.zoneTick(serverId, send, at(36));
    const p = await prisma.orpZone.findUniqueOrThrow({ where: { id: zone.id } });
    expect(p).toMatchObject({ state: "protected", applied: "protected" });
    expect(sent).toContain(`zones.editcustomzone "${zone.zoneName}" allowbuildingdamage 0`);
    await recordPresence(serverId, "alice", true, at(40));
    await z.zoneTick(serverId, send, at(41));
    expect((await prisma.orpZone.findUniqueOrThrow({ where: { id: zone.id } })).state).toBe("unprotected");
    await expect(z.removeOrp(zone.id, { ownerKey: "alice" })).rejects.toThrow(/Only the player/);
    await z.removeOrp(zone.id, { ownerKey: "BOB" });
    sent.length = 0;
    await z.zoneTick(serverId, send, at(42));
    expect(sent).toEqual([`zones.deletecustomzone "${zone.zoneName}"`]);
    expect(await prisma.orpZone.count({ where: { serverId } })).toBe(0);
    const keys = (await prisma.messageOutbox.findMany({ where: { guildId } })).map((m) => m.key);
    expect(keys).toEqual(expect.arrayContaining(["orp.created", "orp.protected", "orp.unprotected", "orp.removed"]));
  });
});
