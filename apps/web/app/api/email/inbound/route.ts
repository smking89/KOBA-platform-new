import { NextResponse, type NextRequest } from "next/server";
import { ingestReceivedEmail, verifyResendWebhook } from "@kobabot/core";

/**
 * Resend calls this for every email sent to an @koba.games address (event email.received). The webhook only carries
 * the email's id; the email itself is fetched from Resend and filed under its mailbox for KOBA staff.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const ok = verifyResendWebhook(
    raw,
    { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature") },
    process.env.RESEND_WEBHOOK_SECRET,
  );
  if (!ok) return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  const event = JSON.parse(raw) as { type?: string; data?: { email_id?: string } };
  if (event.type === "email.received" && event.data?.email_id) {
    try {
      await ingestReceivedEmail(event.data.email_id);
    } catch (err) {
      // 500 makes Resend try again later.
      console.error("Inbound email failed", err);
      return NextResponse.json({ error: "Try again" }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
