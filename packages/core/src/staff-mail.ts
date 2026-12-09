/**
 * KOBA staff mail (koba, 2026-12-09). Every @koba.games address is received by Resend (domain receiving is a
 * catch-all), which calls KOBA's webhook. KOBA files each email under its mailbox so creator and business mail
 * never mix, and staff read and answer them on the site. This avoids paying for one Resend inbox per address.
 *
 * Unknown addresses (hello@, typos) land in support so nothing is lost.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";
import { sendEmail } from "./email";
import { isDevStaff } from "./developer";
import { UserError } from "./errors";

export const MAIL_DOMAIN = "koba.games";

/** koba's mailboxes and what each one is for, in the order the tabs show. */
export const MAILBOXES = [
  { id: "support", label: "Support", group: "Core operations", about: "Player help, account issues, connection trouble and general questions." },
  { id: "admin", label: "Admin", group: "Core operations", about: "Platform management, system alerts, monitoring and staff roles." },
  { id: "creator", label: "Creators", group: "Partnerships", about: "Streamers, content creators and influencers." },
  { id: "partner", label: "Partners", group: "Partnerships", about: "Companies, server networks and brands that want to integrate or partner." },
  { id: "biz", label: "Business", group: "Partnerships", about: "Advertising, commercial deals and big integrations." },
  { id: "safety", label: "Safety", group: "Trust and safety", about: "Player reports, moderation, rule enforcement and staff tickets." },
  { id: "legal", label: "Legal", group: "Trust and safety", about: "Formal documents, privacy, legal notices and escrow records." },
] as const;
export type MailboxId = (typeof MAILBOXES)[number]["id"];
const IDS = new Set<string>(MAILBOXES.map((m) => m.id));

export function isMailbox(id: string): id is MailboxId {
  return IDS.has(id);
}

/** "Support Name <a@b.c>" -> "a@b.c", lower-case. */
function bare(addr: string) {
  const m = /<([^>]+)>/.exec(addr);
  return (m ? m[1]! : addr).trim().toLowerCase();
}

/** Which mailbox an email belongs to, from the addresses it was sent to (To first, then Cc, then the envelope). */
export function mailboxFor(addresses: string[], domain = MAIL_DOMAIN): { mailbox: MailboxId; address: string } {
  const ours = addresses.map(bare).filter((a) => a.endsWith(`@${domain}`));
  for (const a of ours) {
    const local = a.slice(0, a.indexOf("@")).split("+")[0]!;
    if (isMailbox(local)) return { mailbox: local, address: a };
  }
  return { mailbox: "support", address: ours[0] ?? `support@${domain}` };
}

/** An email's HTML as plain text, so nothing from an email ever runs on the KOBA site. */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Checks a Resend webhook's signature (Resend signs with Svix): HMAC-SHA256 of "id.timestamp.body" with the
 * endpoint's signing secret (whsec_...). Refuses anything older than 5 minutes so a copied request can't be replayed.
 */
export function verifyResendWebhook(body: string, headers: { id: string | null; timestamp: string | null; signature: string | null }, secret: string | undefined, now = Date.now()) {
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${headers.id}.${headers.timestamp}.${body}`).digest();
  return headers.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

interface ReceivedEmail {
  id: string;
  from: string;
  to?: string[];
  cc?: string[] | null;
  received_for?: string[] | string | null;
  subject?: string | null;
  text?: string | null;
  html?: string | null;
  message_id?: string | null;
  headers?: Record<string, string> | null;
  created_at?: string;
  authentication?: { spf?: string; dkim?: string; dmarc?: string } | null;
  attachments?: { filename?: string; size?: number }[] | null;
}

const passed = (v: string | undefined) => !v || /^(pass|none|neutral)$/i.test(v);

/** Fetches a received email from Resend and files it. Safe to call twice for the same email. */
export async function ingestReceivedEmail(emailId: string, env: Record<string, string | undefined> = process.env, f: typeof fetch = fetch) {
  const existing = await prisma.staffMail.findUnique({ where: { resendId: emailId }, select: { id: true } });
  if (existing) return existing.id;
  if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
  const res = await f(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, { headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` } });
  if (!res.ok) throw new Error(`Resend wouldn't return received email ${emailId} (${res.status})`);
  const e = (await res.json()) as ReceivedEmail;
  const envelope = Array.isArray(e.received_for) ? e.received_for : e.received_for ? [e.received_for] : [];
  const { mailbox, address } = mailboxFor([...(e.to ?? []), ...(e.cc ?? []), ...envelope]);
  const fromHeader = e.headers?.from ?? e.headers?.From ?? e.from;
  const name = /^\s*"?([^"<]*?)"?\s*</.exec(fromHeader)?.[1]?.trim() ?? "";
  const text = (e.text?.trim() || (e.html ? htmlToText(e.html) : "")).slice(0, 50_000);
  const a = e.authentication ?? {};
  try {
    const row = await prisma.staffMail.create({
      data: {
        resendId: e.id ?? emailId,
        mailbox,
        address,
        fromEmail: bare(e.from).slice(0, 254),
        fromName: name.slice(0, 120),
        subject: (e.subject ?? "").slice(0, 300),
        text,
        attachments: (e.attachments ?? []).slice(0, 50).map((x) => ({ filename: String(x.filename ?? "file").slice(0, 200), size: Number(x.size ?? 0) })),
        messageId: e.message_id?.slice(0, 500) ?? null,
        authOk: passed(a.spf) && passed(a.dkim) && passed(a.dmarc),
        receivedAt: e.created_at ? new Date(e.created_at) : new Date(),
      },
      select: { id: true },
    });
    return row.id;
  } catch (err) {
    // A retry raced the first delivery: it's already filed.
    const again = await prisma.staffMail.findUnique({ where: { resendId: emailId }, select: { id: true } });
    if (again) return again.id;
    throw err;
  }
}

function staffOnly(staffId: string) {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
}

/** Open-mail counts per mailbox, for the tabs. */
export async function staffMailCounts(staffId: string) {
  staffOnly(staffId);
  const rows = await prisma.staffMail.groupBy({ by: ["mailbox"], where: { status: "open" }, _count: { _all: true } });
  return Object.fromEntries(rows.map((r) => [r.mailbox, r._count._all])) as Partial<Record<MailboxId, number>>;
}

export async function listStaffMail(staffId: string, mailbox: MailboxId, status: "open" | "closed" = "open") {
  staffOnly(staffId);
  return prisma.staffMail.findMany({
    where: { mailbox, status },
    orderBy: { receivedAt: status === "open" ? "asc" : "desc" },
    take: 100,
    select: { id: true, fromEmail: true, fromName: true, subject: true, receivedAt: true, authOk: true, address: true, _count: { select: { replies: true } } },
  });
}

export async function getStaffMail(staffId: string, id: string) {
  staffOnly(staffId);
  return prisma.staffMail.findUnique({ where: { id }, include: { replies: { orderBy: { createdAt: "asc" } } } });
}

export async function setStaffMailStatus(staffId: string, id: string, status: "open" | "closed") {
  staffOnly(staffId);
  await prisma.staffMail.update({ where: { id }, data: { status, closedBy: status === "closed" ? staffId : null } });
}

export async function moveStaffMail(staffId: string, id: string, mailbox: string) {
  staffOnly(staffId);
  if (!isMailbox(mailbox)) throw new UserError("mailbox", "Pick one of the KOBA mailboxes.");
  await prisma.staffMail.update({ where: { id }, data: { mailbox } });
}

/** Answers an email from the mailbox it came to (support@ answers as KOBA Support), in the same email thread. */
export async function replyToStaffMail(staffId: string, id: string, text: string, env: Record<string, string | undefined> = process.env, f: typeof fetch = fetch) {
  staffOnly(staffId);
  const body = text.trim();
  if (!body) throw new UserError("reply_empty", "Write a reply first.");
  if (body.length > 20_000) throw new UserError("reply_long", "That reply is too long.");
  const mail = await prisma.staffMail.findUnique({ where: { id } });
  if (!mail) throw new UserError("mail_gone", "That email is gone.");
  const box = MAILBOXES.find((m) => m.id === mail.mailbox) ?? MAILBOXES[0];
  const reply = await prisma.staffMailReply.create({ data: { mailId: id, staffId, text: body } });
  const subject = /^re:/i.test(mail.subject) ? mail.subject : `Re: ${mail.subject || "your message"}`;
  const quoted = mail.text ? `\n\n---\nOn ${mail.receivedAt.toUTCString()}, ${mail.fromName || mail.fromEmail} wrote:\n${mail.text.split("\n").slice(0, 40).map((l) => `> ${l}`).join("\n")}` : "";
  const { id: resendId } = await sendEmail(
    {
      from: `KOBA ${box.label} <${box.id}@${MAIL_DOMAIN}>`,
      to: mail.fromEmail,
      subject,
      text: body + quoted,
      ...(mail.messageId ? { headers: { "In-Reply-To": mail.messageId, References: mail.messageId } } : {}),
      idempotencyKey: `staff-reply-${reply.id}`,
    },
    env,
    f,
  ).catch(async (err) => {
    await prisma.staffMailReply.delete({ where: { id: reply.id } });
    throw err;
  });
  await prisma.staffMailReply.update({ where: { id: reply.id }, data: { resendId } });
  return reply.id;
}
