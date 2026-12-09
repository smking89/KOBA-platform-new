/** Staff, clock in/out and the 3-strike rule against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";
import { shiftPay, weekStart } from "../src/staff";

describe("staff pay maths", () => {
  it("pays hourly for clocked time, active hours only for server time, weekly nothing per shift", () => {
    const base = { paid: true, rateCents: 1200, activeMinutes: 30 };
    expect(shiftPay({ ...base, payType: "hourly" }, 90)).toBe(1800);
    expect(shiftPay({ ...base, payType: "active" }, 90)).toBe(600);
    expect(shiftPay({ ...base, payType: "weekly" }, 90)).toBe(0);
    expect(shiftPay({ ...base, paid: false, payType: "hourly" }, 90)).toBe(0);
  });
  it("starts weeks on Monday UTC", () => {
    expect(weekStart(new Date("2026-12-09T12:00:00Z")).toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(weekStart(new Date("2026-12-13T23:59:00Z")).toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });
});

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("staff and strikes", async () => {
  const { prisma } = await import("../src/db");
  const st = await import("../src/staff");
  const sk = await import("../src/strikes");
  const { recordPresence } = await import("../src/ingame");
  const guildId = "g-staff";
  const owner = "100000";
  const mod = "200000";
  let serverId = "";
  const t0 = new Date("2026-12-09T12:00:00Z");
  const at = (min: number) => new Date(t0.getTime() + min * 60_000);

  beforeEach(async () => {
    await prisma.guild.deleteMany({ where: { id: guildId } });
    await prisma.guild.create({ data: { id: guildId, name: "Staffed" } });
    serverId = (await prisma.gameServer.create({ data: { guildId, name: "Main", host: "h", rconPort: 1, rconPasswordEnc: "x" } })).id;
    await prisma.playerLink.create({ data: { guildId, discordId: mod, gamertag: "ModTag" } });
  });

  it("needs the pay terms before paid staff, then invite, accept and role sync", async () => {
    await expect(st.inviteStaff(guildId, owner, { discordId: mod, username: "mod" }, { role: "moderator", paid: true, payType: "hourly", rateCents: 1500 })).rejects.toThrow("pay terms");
    await st.acceptStaffTerms(guildId, owner);
    await st.saveStaffSettings(guildId, { roleMap: { moderator: "333333", admin: "444444" } });
    const m = await st.inviteStaff(guildId, owner, { discordId: mod, username: "mod" }, { role: "moderator", paid: true, payType: "hourly", rateCents: 1500 });
    expect(m.status).toBe("invited");
    await expect(st.clockIn(guildId, mod, t0)).rejects.toThrow("aren't on the staff");
    await st.respondToInvite(guildId, mod, true, t0);
    const sync = await st.pendingStaffRoleSyncs([guildId]);
    expect(sync[0]).toMatchObject({ discordId: mod, add: ["333333"], remove: ["444444"] });
    await st.markStaffRoleSynced(sync[0]!.id);
    expect(await st.pendingStaffRoleSyncs([guildId])).toHaveLength(0);
  });

  it("only clocks in on a server or in voice, counts active minutes and clocks out the absent", async () => {
    await st.acceptStaffTerms(guildId, owner);
    await st.inviteStaff(guildId, owner, { discordId: mod, username: "mod" }, { role: "moderator", paid: true, payType: "active", rateCents: 600, shiftHours: 2 });
    await st.respondToInvite(guildId, mod, true);
    await expect(st.clockIn(guildId, mod, t0)).rejects.toThrow("Join one of the game servers");
    await recordPresence(serverId, "ModTag", true, t0);
    const shift = await st.clockIn(guildId, mod, t0);
    expect(shift.startedVia).toBe("server");
    await expect(st.clockIn(guildId, mod, t0)).rejects.toThrow("already clocked in");
    for (let i = 1; i <= 30; i++) await st.staffTick(at(i));
    expect((await prisma.staffShift.findUniqueOrThrow({ where: { id: shift.id } })).activeMinutes).toBe(30);
    // Leaves the server but sits in voice: still clocked in, no more active minutes.
    await recordPresence(serverId, "ModTag", false, at(30));
    await st.setStaffVoice(guildId, mod, "555555", at(30));
    for (let i = 31; i <= 40; i++) await st.staffTick(at(i));
    let s = await prisma.staffShift.findUniqueOrThrow({ where: { id: shift.id } });
    expect(s.endedAt).toBeNull();
    expect(s.activeMinutes).toBe(30);
    // Leaves voice too: clocked out after 15 away minutes, paid up to when they left.
    await st.setStaffVoice(guildId, mod, null, at(40));
    const ended = [];
    for (let i = 41; i <= 60; i++) ended.push(...(await st.staffTick(at(i))));
    expect(ended).toHaveLength(1);
    s = await prisma.staffShift.findUniqueOrThrow({ where: { id: shift.id } });
    expect(s.endedBy).toBe("away");
    expect(s.minutes).toBe(40);
    expect(s.earnedCents).toBe(300); // 30 active minutes at $6/h
    const e = await st.staffEarnings(s.staffId, at(61));
    expect(e.week.earnedCents).toBe(300);
    expect(e.open).toBeNull();
  });

  it("ends a shift when its hours are up, and on termination", async () => {
    await st.inviteStaff(guildId, owner, { discordId: mod, username: "mod" }, { role: "support", paid: false, shiftHours: 1 });
    await st.respondToInvite(guildId, mod, true);
    await st.setStaffVoice(guildId, mod, "555555", t0);
    const shift = await st.clockIn(guildId, mod, t0);
    expect(shift.startedVia).toBe("voice");
    await st.staffTick(at(61));
    const s = await prisma.staffShift.findUniqueOrThrow({ where: { id: shift.id } });
    expect(s).toMatchObject({ endedBy: "shift_over", minutes: 60, earnedCents: 0 });
    await st.clockIn(guildId, mod, at(70));
    const member = await prisma.staffMember.findFirstOrThrow({ where: { guildId, discordId: mod } });
    await expect(st.terminateStaff(guildId, member.id, owner, "")).rejects.toThrow("Say why");
    await st.terminateStaff(guildId, member.id, owner, "No longer active", at(80));
    expect(await st.openShift(member.id)).toBeNull();
    expect((await prisma.staffMember.findUniqueOrThrow({ where: { id: member.id } })).status).toBe("terminated");
    // Invited again later: a clean start.
    const again = await st.inviteStaff(guildId, owner, { discordId: mod, username: "mod" }, { role: "admin", paid: false });
    expect(again).toMatchObject({ status: "invited", terminatedReason: null, role: "admin" });
  });

  it("shows assignments for the person, their role and everyone", async () => {
    await st.inviteStaff(guildId, owner, { discordId: mod, username: "mod" }, { role: "moderator", paid: false });
    const m = await st.respondToInvite(guildId, mod, true);
    await st.createAssignment(guildId, owner, { title: "Check reports", staffId: m.id });
    await st.createAssignment(guildId, owner, { title: "Mods: watch chat", roles: ["moderator"] });
    await st.createAssignment(guildId, owner, { title: "Admins only", roles: ["admin"] });
    const all = await st.createAssignment(guildId, owner, { title: "Everyone: wipe prep" });
    expect((await st.assignmentsFor(m)).map((a) => a.title).sort()).toEqual(["Check reports", "Everyone: wipe prep", "Mods: watch chat"]);
    await st.completeAssignment(guildId, mod, all.id, "Done");
    await expect(st.completeAssignment(guildId, mod, all.id)).rejects.toThrow("already done");
  });

  it("warns, strikes, then bans; appeals can lift the ban; strikes expire", async () => {
    await expect(sk.issueStrike(guildId, owner, { gamertag: "Griefer", reason: "Spam" })).rejects.toThrow("3-strike rule is off");
    await st.saveStaffSettings(guildId, { strikesEnabled: true, strikeExpiryDays: 30 });
    const a = await sk.issueStrike(guildId, owner, { gamertag: "ModTag", reason: "Spam in chat", proof: "https://clips.example/1" }, t0);
    expect(a).toMatchObject({ level: 1, discordId: mod, banState: "none" });
    await expect(sk.issueStrike(guildId, owner, { gamertag: "ModTag", reason: "x", proof: "javascript:alert(1)" })).rejects.toThrow();
    await sk.issueStrike(guildId, owner, { gamertag: "modtag", reason: "Toxic" }, at(1));
    const ban = await sk.issueStrike(guildId, owner, { gamertag: "ModTag", reason: "Cheating" }, at(2));
    expect(ban).toMatchObject({ level: 3, banState: "ban" });
    await expect(sk.issueStrike(guildId, owner, { gamertag: "ModTag", reason: "Again" }, at(3))).rejects.toThrow("already has 3");
    expect(await sk.pendingStrikeBans([guildId])).toHaveLength(1);
    await sk.markStrikeBan(ban.id, "ban", true);
    // The player appeals the ban and staff overturn it: an unban is queued.
    await sk.appealStrike(guildId, mod, ban.id, "That wasn't me, I was offline.", at(4));
    await expect(sk.appealStrike(guildId, mod, ban.id, "Please look again at it", at(5))).rejects.toThrow("already appealed");
    await sk.decideStrike(guildId, ban.id, owner, true, "Clip was another player", at(6));
    const lifted = await prisma.strike.findUniqueOrThrow({ where: { id: ban.id } });
    expect(lifted).toMatchObject({ status: "overturned", appealStatus: "overturned", banState: "unban" });
    await sk.markStrikeBan(ban.id, "unban", false, "offline");
    expect((await prisma.strike.findUniqueOrThrow({ where: { id: ban.id } })).banState).toBe("unban_failed");
    await sk.retryStrikeBan(guildId, ban.id);
    await sk.markStrikeBan(ban.id, "unban", true);
    expect((await prisma.strike.findUniqueOrThrow({ where: { id: ban.id } })).banState).toBe("none");
    expect(await sk.activeStrikes(guildId, "ModTag", at(7))).toHaveLength(2);
    expect(await sk.activeStrikes(guildId, "ModTag", new Date(t0.getTime() + 31 * 86_400_000))).toHaveLength(0);
  });
});
