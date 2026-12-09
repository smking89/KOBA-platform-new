/** Direct messages: blocks, "nobody" setting, limits, unread, unsend, reports. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("direct messages", async () => {
  const { prisma } = await import("../src/db");
  const dm = await import("../src/dms");
  const A = "dm-a";
  const B = "dm-b";
  const C = "dm-c";

  beforeEach(async () => {
    const ids = [A, B, C];
    await prisma.dmConversation.deleteMany({ where: { OR: [{ userA: { in: ids } }, { userB: { in: ids } }] } });
    await prisma.dmBlock.deleteMany({ where: { blockerId: { in: ids } } });
    await prisma.dmSettings.deleteMany({ where: { userId: { in: ids } } });
  });

  it("sends, lists unread and marks read", async () => {
    const c = await dm.openDmConversation(A, B);
    expect((await dm.openDmConversation(B, A)).id).toBe(c.id);
    await dm.sendDm(A, c.id, { body: "hi" });
    await dm.sendDm(A, c.id, { body: "you there?" });
    expect(await dm.unreadDmCount(B)).toBe(1);
    expect(await dm.unreadDmCount(A)).toBe(0);
    const list = await dm.listDmConversations(B);
    expect(list[0]).toMatchObject({ id: c.id, unread: true, preview: "you there?" });
    const read = await dm.readDmConversation(B, c.id);
    expect(read.messages.map((m) => m.body)).toEqual(["hi", "you there?"]);
    expect(await dm.unreadDmCount(B)).toBe(0);
    await dm.sendDm(A, c.id, { body: "ok" });
    expect(await dm.unreadDmCount(B)).toBe(1);
  });

  it("respects blocks and the nobody setting, and keeps others out", async () => {
    const c = await dm.openDmConversation(A, B);
    await dm.sendDm(A, c.id, { body: "hi" });
    await expect(dm.sendDm(C, c.id, { body: "x" })).rejects.toThrow(/wasn't found/);
    await dm.blockDmUser(B, A);
    await expect(dm.sendDm(A, c.id, { body: "x" })).rejects.toThrow(/can't message/);
    await expect(dm.sendDm(B, c.id, { body: "x" })).rejects.toThrow(/can't message/);
    await dm.unblockDmUser(B, A);
    await dm.saveDmSettings(C, { allow: "nobody" });
    await expect(dm.openDmConversation(A, C)).rejects.toThrow(/isn't taking/);
    await expect(dm.openDmConversation(A, A)).rejects.toThrow(/yourself/);
  });

  it("rejects empty, long and non-KLIPY messages, and limits bursts", async () => {
    const c = await dm.openDmConversation(A, B);
    await expect(dm.sendDm(A, c.id, { body: "  " })).rejects.toThrow(/Write a message/);
    await expect(dm.sendDm(A, c.id, { body: "x".repeat(1001) })).rejects.toThrow(/up to 1000/);
    await expect(dm.sendDm(A, c.id, { media: { kind: "gif", slug: "a", url: "https://evil.io/a.gif" } })).rejects.toThrow(/can't be sent/);
    for (let i = 0; i < 20; i++) await dm.sendDm(A, c.id, { body: `m${i}` });
    await expect(dm.sendDm(A, c.id, { body: "one more" })).rejects.toThrow(/Slow down/);
  });

  it("unsend wipes the message but a report keeps its copy", async () => {
    const c = await dm.openDmConversation(A, B);
    const { message } = await dm.sendDm(A, c.id, { body: "rude words", media: { kind: "gif", slug: "g", url: "https://static.klipy.com/g.webp" } });
    await expect(dm.reportDm(A, message.id, "Spam or scam")).rejects.toThrow(/wasn't found/);
    await dm.reportDm(B, message.id, "Harassment or bullying");
    await dm.unsendDm(A, message.id);
    const read = await dm.readDmConversation(B, c.id);
    expect(read.messages[0]).toMatchObject({ unsent: true, body: "", media: null });
    const r = await prisma.dmReport.findFirstOrThrow({ where: { messageId: message.id } });
    expect(r.snapshot).toContain("rude words");
    expect(r.snapshot).toContain("static.klipy.com/g.webp");
  });
});
