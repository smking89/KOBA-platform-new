import { prisma } from "./db";
import { UserError } from "./errors";

/** Support tickets: a private channel per ticket between the player and staff. */

export const TICKET_LIMITS = { topics: 10, topic: 40, subject: 100, welcome: 1000, maxOpen: 5 } as const;

export type TicketSettingsInput = {
  enabled: boolean;
  categoryId: string | null;
  supportRoleIds: string[];
  logChannelId: string | null;
  topics: string[];
  welcome: string;
  maxOpen: number;
};

const DEFAULT_TOPICS = ["Support", "Report a player", "Shop or purchase", "Appeal a ban"];
const DEFAULT_WELCOME = "Thanks for opening a ticket. Tell us what happened and staff will reply here.";
const snowflake = (v: string | null | undefined) => (v && /^\d{5,25}$/.test(v) ? v : null);

export async function getTicketSettings(guildId: string) {
  return (
    (await prisma.ticketSettings.findUnique({ where: { guildId } })) ?? {
      guildId,
      enabled: true,
      categoryId: null,
      supportRoleIds: [] as string[],
      logChannelId: null,
      topics: DEFAULT_TOPICS,
      welcome: DEFAULT_WELCOME,
      maxOpen: 1,
      updatedAt: new Date(0),
    }
  );
}

export function cleanTicketSettings(input: TicketSettingsInput): TicketSettingsInput {
  const topics = [...new Set(input.topics.map((t) => t.replace(/\s+/g, " ").trim().slice(0, TICKET_LIMITS.topic)).filter(Boolean))].slice(0, TICKET_LIMITS.topics);
  return {
    enabled: !!input.enabled,
    categoryId: snowflake(input.categoryId),
    supportRoleIds: [...new Set(input.supportRoleIds.map(snowflake).filter((v): v is string => !!v))].slice(0, 20),
    logChannelId: snowflake(input.logChannelId),
    topics: topics.length ? topics : DEFAULT_TOPICS,
    welcome: input.welcome.trim().slice(0, TICKET_LIMITS.welcome) || DEFAULT_WELCOME,
    maxOpen: Math.min(TICKET_LIMITS.maxOpen, Math.max(1, Math.round(Number.isFinite(input.maxOpen) ? input.maxOpen : 1))),
  };
}

export async function saveTicketSettings(guildId: string, input: TicketSettingsInput) {
  const data = cleanTicketSettings(input);
  return prisma.ticketSettings.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
}

/** ticket-0042 */
export const ticketName = (n: number) => `ticket-${String(n).padStart(4, "0")}`;

/** Makes the ticket row with the next number. The bot then makes its channel. */
export async function openTicket(guildId: string, openerId: string, input: { topic: string; subject: string }) {
  const settings = await getTicketSettings(guildId);
  if (!settings.enabled) throw new UserError("tickets_off", "Tickets are off on this server.");
  const topic = settings.topics.includes(input.topic) ? input.topic : settings.topics[0]!;
  const subject = input.subject.replace(/\s+/g, " ").trim().slice(0, TICKET_LIMITS.subject);
  if (subject.length < 3) throw new UserError("ticket_subject", "Say in a few words what the ticket is about.");
  const open = await prisma.ticket.count({ where: { guildId, openerId, status: "open" } });
  if (open >= settings.maxOpen) throw new UserError("ticket_many", settings.maxOpen === 1 ? "You already have a ticket open. Use that one." : `You already have ${open} tickets open.`);
  // Two tickets opened at the same moment can race for a number; try again on a clash.
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await prisma.ticket.findFirst({ where: { guildId }, orderBy: { number: "desc" }, select: { number: true } });
    try {
      return await prisma.ticket.create({ data: { guildId, openerId, topic, subject, number: (last?.number ?? 0) + 1 } });
    } catch (err) {
      if ((err as { code?: string }).code !== "P2002") throw err;
    }
  }
  throw new UserError("ticket_busy", "Lots of tickets are opening right now. Try again.");
}

export function setTicketChannel(ticketId: string, channelId: string) {
  return prisma.ticket.update({ where: { id: ticketId }, data: { channelId } });
}

/** Removes a ticket whose channel couldn't be made. */
export function dropTicket(ticketId: string) {
  return prisma.ticket.delete({ where: { id: ticketId } }).catch(() => null);
}

export async function ticketByChannel(guildId: string, channelId: string) {
  return prisma.ticket.findFirst({ where: { guildId, channelId, status: "open" } });
}

export async function claimTicket(guildId: string, ticketId: string, staffId: string) {
  const t = await prisma.ticket.findFirst({ where: { id: ticketId, guildId, status: "open" } });
  if (!t) throw new UserError("ticket_closed", "This ticket is closed.");
  if (t.claimedBy) throw new UserError("ticket_claimed", `<@${t.claimedBy}> already has this ticket.`);
  return prisma.ticket.update({ where: { id: t.id }, data: { claimedBy: staffId } });
}

export async function closeTicket(guildId: string, ticketId: string, closedBy: string, note = "") {
  const t = await prisma.ticket.findFirst({ where: { id: ticketId, guildId, status: "open" } });
  if (!t) throw new UserError("ticket_closed", "This ticket is already closed.");
  return prisma.ticket.update({ where: { id: t.id }, data: { status: "closed", closedBy, closedAt: new Date(), closeNote: note.trim().slice(0, 500) || null } });
}
