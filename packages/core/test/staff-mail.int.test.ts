/** Staff mail: filing received email and answering it. Skipped when TEST_DATABASE_URL is not set. */
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.STAFF_USER_IDS = "sm-staff";
const run = url ? describe : describe.skip;

run("staff mail", async () => {
  const { prisma } = await import("../src/db");
  const m = await import("../src/staff-mail");
  const env = { RESEND_API_KEY: "re_test", EMAIL_FROM: "KOBA <no-reply@koba.games>" };
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  const f = (async (u: string, init?: RequestInit) => {
    if (u.includes("/emails/receiving/")) {
      return new Response(
        JSON.stringify({
          id: "sm-email-1",
          from: "streamer@example.com",
          to: ["creator@koba.games"],
          subject: "Sponsorship",
          html: "<p>Hi KOBA</p>",
          message_id: "<abc@example.com>",
          headers: { from: '"Big Streamer" <streamer@example.com>' },
          authentication: { spf: "pass", dkim: "pass", dmarc: "pass" },
          attachments: [{ filename: "deck.pdf", size: 10 }],
        }),
      );
    }
    sent.push({ url: u, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ id: "out-1" }));
  }) as unknown as typeof fetch;

  beforeAll(async () => {
    await prisma.staffMail.deleteMany({ where: { resendId: { startsWith: "sm-" } } });
  });

  it("files a received email once, under its mailbox", async () => {
    const id = await m.ingestReceivedEmail("sm-email-1", env, f);
    expect(await m.ingestReceivedEmail("sm-email-1", env, f)).toBe(id);
    const mail = await m.getStaffMail("sm-staff", id);
    expect(mail).toMatchObject({ mailbox: "creator", fromName: "Big Streamer", fromEmail: "streamer@example.com", text: "Hi KOBA", authOk: true });
    expect((await m.staffMailCounts("sm-staff")).creator).toBeGreaterThanOrEqual(1);
  });

  it("answers from the mailbox it came to, in the same thread", async () => {
    const mail = await prisma.staffMail.findUniqueOrThrow({ where: { resendId: "sm-email-1" } });
    await m.replyToStaffMail("sm-staff", mail.id, "Thanks, we'll be in touch.", env, f);
    const out = sent.at(-1)!;
    expect(out.body).toMatchObject({ from: "KOBA Creators <creator@koba.games>", to: ["streamer@example.com"], subject: "Re: Sponsorship" });
    expect(out.body.headers).toEqual({ "In-Reply-To": "<abc@example.com>", References: "<abc@example.com>" });
    await m.moveStaffMail("sm-staff", mail.id, "partner");
    await m.setStaffMailStatus("sm-staff", mail.id, "closed");
    expect(await prisma.staffMail.findUnique({ where: { id: mail.id } })).toMatchObject({ mailbox: "partner", status: "closed" });
  });

  it("is staff only", async () => {
    await expect(m.listStaffMail("not-staff", "support")).rejects.toMatchObject({ code: "staff" });
  });
});
