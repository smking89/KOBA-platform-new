import { prisma } from "./db";
import { UserError } from "./errors";

/**
 * Minted currencies (ASTRObot parity). A minted currency only comes from play: staff give and money
 * redeem codes are refused (economy.ts applyChange, rewards.ts createVoucher). The owner can turn it on,
 * but only a member vote turns it off: 24 hours, linked members vote, it passes with 60% yes.
 */

export const MINTED_PASS_PCT = 60;
export const MINTED_VOTE_HOURS = 24;

export function mintedTally(ballots: { yes: boolean }[]) {
  const yes = ballots.filter((b) => b.yes).length;
  const total = ballots.length;
  return { yes, no: total - yes, total, pct: total ? Math.round((yes / total) * 100) : 0, passed: total > 0 && yes * 100 >= MINTED_PASS_PCT * total };
}

/** Dashboard: starts the vote. The bot posts the card in the channel on its next tick. */
export async function startMintedVote(guildId: string, currencyId: string, channelId: string, startedBy: string, now = new Date()) {
  const c = await prisma.currency.findFirst({ where: { id: currencyId, guildId } });
  if (!c) throw new UserError("currency", "That currency is gone.");
  if (!c.minted) throw new UserError("not_minted", `${c.name} isn't minted.`);
  if (!/^\d{5,25}$/.test(channelId)) throw new UserError("channel", "Pick the channel to hold the vote in.");
  const open = await prisma.mintedVote.findFirst({ where: { currencyId, status: "open" } });
  if (open) throw new UserError("open", `A vote on ${c.name} is already running.`);
  return prisma.mintedVote.create({ data: { guildId, currencyId, channelId, startedBy, endsAt: new Date(now.getTime() + MINTED_VOTE_HOURS * 3600_000) } });
}

/** A linked member votes (or changes their vote). */
export async function castMintedVote(voteId: string, guildId: string, userId: string, yes: boolean, now = new Date()) {
  const v = await prisma.mintedVote.findFirst({ where: { id: voteId, guildId } });
  if (!v || v.status !== "open" || v.endsAt <= now) throw new UserError("closed", "This vote has ended.");
  const linked = await prisma.playerLink.findUnique({ where: { guildId_discordId: { guildId, discordId: userId } } });
  if (!linked) throw new UserError("link", "Only members with a linked gamertag can vote. Use /link first.");
  await prisma.mintedBallot.upsert({ where: { voteId_userId: { voteId, userId } }, create: { voteId, userId, yes }, update: { yes } });
  return mintedTally(await prisma.mintedBallot.findMany({ where: { voteId } }));
}

export async function mintedVoteState(voteId: string) {
  const v = await prisma.mintedVote.findUnique({ where: { id: voteId }, include: { ballots: true } });
  if (!v) return null;
  const currency = await prisma.currency.findUnique({ where: { id: v.currencyId } });
  return { vote: v, currency, tally: mintedTally(v.ballots) };
}

/** Votes the bot still has to post. */
export const unpostedMintedVotes = () => prisma.mintedVote.findMany({ where: { status: "open", messageId: null }, take: 20 });

/** Closes votes whose time is up. A passed vote turns minted off. Returns the closed votes. */
export async function finishMintedVotes(now = new Date()) {
  const due = await prisma.mintedVote.findMany({ where: { status: "open", endsAt: { lte: now } }, include: { ballots: true }, take: 20 });
  const done = [];
  for (const v of due) {
    const tally = mintedTally(v.ballots);
    const status = tally.passed ? "passed" : "failed";
    const claimed = await prisma.mintedVote.updateMany({ where: { id: v.id, status: "open" }, data: { status } });
    if (!claimed.count) continue;
    if (tally.passed) await prisma.currency.update({ where: { id: v.currencyId }, data: { minted: false } });
    await prisma.auditLog.create({ data: { guildId: v.guildId, actorId: "system", action: "currency.minted_vote", target: v.currencyId, details: { status, yes: tally.yes, no: tally.no } } });
    done.push({ ...v, status, tally });
  }
  return done;
}
