import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { htmlToText, mailboxFor, verifyResendWebhook } from "../src/staff-mail";

describe("KOBA staff mail", () => {
  it("files each email under its mailbox", () => {
    expect(mailboxFor(["creator@koba.games"])).toEqual({ mailbox: "creator", address: "creator@koba.games" });
    expect(mailboxFor(["Someone <someone@gmail.com>", "KOBA Partners <Partner@KOBA.games>"]).mailbox).toBe("partner");
    expect(mailboxFor(["legal+escrow@koba.games"]).mailbox).toBe("legal");
    // Unknown addresses land in support so nothing is lost.
    expect(mailboxFor(["hello@koba.games"])).toEqual({ mailbox: "support", address: "hello@koba.games" });
    expect(mailboxFor([]).mailbox).toBe("support");
  });

  it("turns HTML into plain text, dropping scripts", () => {
    expect(htmlToText("<style>p{}</style><p>Hi &amp; welcome</p><script>alert(1)</script><br>Bye")).toBe("Hi & welcome\n\nBye");
  });

  it("checks Resend's webhook signature", () => {
    const secret = `whsec_${Buffer.from("test-secret-key").toString("base64")}`;
    const body = '{"type":"email.received","data":{"email_id":"e1"}}';
    const now = 1_800_000_000_000;
    const ts = String(now / 1000);
    const sig = createHmac("sha256", Buffer.from("test-secret-key")).update(`msg_1.${ts}.${body}`).digest("base64");
    const h = { id: "msg_1", timestamp: ts, signature: `v1,bad v1,${sig}` };
    expect(verifyResendWebhook(body, h, secret, now)).toBe(true);
    expect(verifyResendWebhook(body + " ", h, secret, now)).toBe(false);
    expect(verifyResendWebhook(body, h, secret, now + 10 * 60_000)).toBe(false);
    expect(verifyResendWebhook(body, h, undefined, now)).toBe(false);
  });
});
