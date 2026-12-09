/**
 * Email through Resend (https://resend.com). The API key stays in the server's .env (RESEND_API_KEY) and the sender
 * address in EMAIL_FROM, e.g. "KOBA <no-reply@koba.games>" (the domain must be verified in Resend).
 * With no key, nothing is sent and sendEmail says so, so features can hide their email options.
 */
import { UserError } from "./errors";

export function emailConfigured(env: Record<string, string | undefined> = process.env) {
  return !!(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export interface Email {
  to: string | string[];
  subject: string;
  /** Plain text version, always sent so every mail app can read it. */
  text: string;
  html?: string;
  replyTo?: string;
  /** Sender, when not EMAIL_FROM, e.g. "KOBA Support <support@koba.games>". */
  from?: string;
  /** Extra headers, e.g. In-Reply-To and References so a reply lands in the same thread. */
  headers?: Record<string, string>;
  /** Resend refuses a second send with the same key for 24 hours, so a retry never mails twice. */
  idempotencyKey?: string;
}

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function isEmail(s: string) {
  return s.length <= 254 && EMAIL_RE.test(s);
}

/** Sends one email. Returns Resend's message id. */
export async function sendEmail(mail: Email, env: Record<string, string | undefined> = process.env, f: typeof fetch = fetch): Promise<{ id: string }> {
  if (!emailConfigured(env)) throw new UserError("email_off", "Email isn't set up on this KOBA server yet.");
  const to = Array.isArray(mail.to) ? mail.to : [mail.to];
  if (!to.length || to.length > 50 || !to.every(isEmail)) throw new UserError("email_to", "That email address doesn't look right.");
  const res = await f("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      ...(mail.idempotencyKey ? { "Idempotency-Key": mail.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: mail.from ?? env.EMAIL_FROM,
      to,
      subject: mail.subject.slice(0, 200),
      text: mail.text,
      ...(mail.html ? { html: mail.html } : {}),
      ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      ...(mail.headers ? { headers: mail.headers } : {}),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok || !body.id) throw new Error(`Resend refused the email (${res.status}): ${body.message ?? "no reason given"}`);
  return { id: body.id };
}
