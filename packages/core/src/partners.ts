import { prisma } from "./db";
import { UserError } from "./errors";

/** Server partnerships: one server asks another to partner; the other accepts or declines. */

const snowflake = (v: string | null | undefined) => (v && /^\d{5,25}$/.test(v) ? v : null);
const httpsUrl = (v: string | null | undefined) => {
  const s = (v ?? "").trim();
  if (!s) return null;
  if (!/^https:\/\/(discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]+$/i.test(s)) throw new UserError("invite", "Use a Discord invite link, like https://discord.gg/abc123");
  return s;
};

export type PartnerSettingsInput = { open: boolean; inboxChannelId: string | null; announceChannelId: string | null; minMembers: number; inviteUrl: string | null };

export async function getPartnerSettings(guildId: string) {
  return (await prisma.partnerSettings.findUnique({ where: { guildId } })) ?? { guildId, open: true, inboxChannelId: null, announceChannelId: null, minMembers: 0, inviteUrl: null, updatedAt: new Date(0) };
}

export async function savePartnerSettings(guildId: string, input: PartnerSettingsInput) {
  const data = {
    open: !!input.open,
    inboxChannelId: snowflake(input.inboxChannelId),
    announceChannelId: snowflake(input.announceChannelId),
    minMembers: Math.max(0, Math.min(1_000_000, Math.round(input.minMembers || 0))),
    inviteUrl: httpsUrl(input.inviteUrl),
  };
  return prisma.partnerSettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

/** Sends a request. The target must use KOBAbot and take requests, and the sender must meet its member minimum. */
export async function requestPartnership(input: { fromGuildId: string; toGuildId: string; requesterId: string; brand: string; pitch: string; inviteUrl: string | null; days: number; memberCount: number }) {
  const to = snowflake(input.toGuildId.trim());
  if (!to) throw new UserError("target", "Type the other server's ID (right-click the server icon > Copy Server ID).");
  if (to === input.fromGuildId) throw new UserError("self", "That's this server.");
  if (!(await prisma.guild.findUnique({ where: { id: to } }))) throw new UserError("missing", "That server doesn't use KOBAbot.");
  const t = await getPartnerSettings(to);
  if (!t.open) throw new UserError("closed", "That server isn't taking partnership requests.");
  if (input.memberCount < t.minMembers) throw new UserError("small", `That server wants partners with at least ${t.minMembers} members.`);
  const pending = await prisma.partnership.findFirst({ where: { fromGuildId: input.fromGuildId, toGuildId: to, status: { in: ["pending", "accepted"] } } });
  if (pending) throw new UserError("dupe", pending.status === "pending" ? "You already have a request waiting there." : "You're already partners.");
  const brand = input.brand.trim().slice(0, 60);
  const pitch = input.pitch.trim().slice(0, 1000);
  if (brand.length < 2 || pitch.length < 10) throw new UserError("short", "Add a name and a few words on why you'd be good partners.");
  const own = await getPartnerSettings(input.fromGuildId);
  return prisma.partnership.create({
    data: { fromGuildId: input.fromGuildId, toGuildId: to, requesterId: input.requesterId, brand, pitch, inviteUrl: httpsUrl(input.inviteUrl) ?? own.inviteUrl, days: Math.max(1, Math.min(365, Math.round(input.days || 30))), memberCount: input.memberCount },
  });
}

/** The target server answers. Accepting starts the partnership for its agreed days. */
export async function answerPartnership(id: string, guildId: string, userId: string, accept: boolean, now = new Date()) {
  const p = await prisma.partnership.findFirst({ where: { id, toGuildId: guildId } });
  if (!p || p.status !== "pending") throw new UserError("gone", "This request was already answered.");
  const done = await prisma.partnership.updateMany({
    where: { id, status: "pending" },
    data: accept ? { status: "accepted", answeredBy: userId, answeredAt: now, endsAt: new Date(now.getTime() + p.days * 86_400_000) } : { status: "declined", answeredBy: userId, answeredAt: now },
  });
  if (done.count === 0) throw new UserError("gone", "This request was already answered.");
  return prisma.partnership.findUniqueOrThrow({ where: { id } });
}

/** Either server ends a partnership early. */
export async function endPartnership(id: string, guildId: string) {
  const p = await prisma.partnership.findFirst({ where: { id, status: "accepted", OR: [{ fromGuildId: guildId }, { toGuildId: guildId }] } });
  if (!p) throw new UserError("gone", "That partnership isn't active.");
  return prisma.partnership.update({ where: { id }, data: { status: "ended", endsAt: new Date() } });
}

export function partnershipsFor(guildId: string) {
  return prisma.partnership.findMany({ where: { OR: [{ fromGuildId: guildId }, { toGuildId: guildId }] }, orderBy: { createdAt: "desc" }, take: 50 });
}

export async function expirePartnerships(now = new Date()) {
  const r = await prisma.partnership.updateMany({ where: { status: "accepted", endsAt: { lte: now } }, data: { status: "ended" } });
  return r.count;
}
