"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, acceptNetworkInvite, createNetwork, declineNetworkInvite, inviteToNetwork, leaveNetwork, renameNetworkCurrency, voteOnInvite, endPartnership, savePartnerSettings, savePassRewards, savePassSettings, startNewSeason, createVoucher, saveBountySettings, saveReferralSettings, createGiveaway, createPoll, parseDuration, prisma, requestRoleMenuPost, saveLfgSettings, saveRoleMenu, saveTicketSettings, splitChoices } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const num = (fd: FormData, k: string) => Number(String(fd.get(k) ?? "").trim()) || 0;

async function run(guildId: string, page: string, fn: () => Promise<unknown>): Promise<never> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof UserError) redirect(`/dashboard/${guildId}${page}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath(`/dashboard/${guildId}${page}`);
  redirect(`/dashboard/${guildId}${page}?saved=1`);
}

export async function saveLfgAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/lfg", async () => {
    await saveLfgSettings(guildId, {
      enabled: fd.get("enabled") === "on",
      channelId: str(fd, "channelId", 25) || null,
      pingRoleId: str(fd, "pingRoleId", 25) || null,
      maxSize: num(fd, "maxSize"),
      expiryHours: num(fd, "expiryHours"),
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "lfg.settings" } });
  });
}

export async function closeLfgAction(guildId: string, postId: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/lfg", async () => {
    // Ends it now: the bot closes it within a minute and updates its Discord message.
    await prisma.lfgPost.updateMany({ where: { id: postId, guildId, status: { in: ["open", "full"] } }, data: { expiresAt: new Date() } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "lfg.close", target: postId } });
  });
}

export async function saveTicketsAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/tickets", async () => {
    await saveTicketSettings(guildId, {
      enabled: fd.get("enabled") === "on",
      categoryId: str(fd, "categoryId", 25) || null,
      supportRoleIds: fd.getAll("supportRoleIds").map(String),
      logChannelId: str(fd, "logChannelId", 25) || null,
      topics: str(fd, "topics", 1000).split("\n"),
      welcome: str(fd, "welcome", 1000),
      maxOpen: num(fd, "maxOpen"),
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "ticket.settings" } });
  });
}

export async function createGiveawayAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/giveaways", async () => {
    const durationMs = parseDuration(str(fd, "duration", 20));
    if (!durationMs) throw new UserError("duration", "Write the time like 30m, 2h or 3d.");
    const g = await createGiveaway(guildId, session.userId, str(fd, "channelId", 25), {
      prize: str(fd, "prize", 100),
      details: str(fd, "details", 500),
      winnerCount: num(fd, "winners") || 1,
      durationMs,
      requiredRoleId: str(fd, "roleId", 25) || null,
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "giveaway.start", target: g.prize } });
  });
}

/** Ends now: KOBAbot draws and announces the winners within 15 seconds. */
export async function endGiveawayAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/giveaways", async () => {
    await prisma.giveaway.updateMany({ where: { id, guildId, status: "open" }, data: { endsAt: new Date() } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "giveaway.end", target: id } });
  });
}

export async function createPollAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/polls", async () => {
    const raw = str(fd, "duration", 20);
    const durationMs = raw ? parseDuration(raw) : null;
    if (raw && !durationMs) throw new UserError("duration", "Write the time like 2h or 3d, or leave it empty.");
    const p = await createPoll(guildId, session.userId, str(fd, "channelId", 25), { question: str(fd, "question", 200), choices: splitChoices(str(fd, "choices", 1000)), durationMs });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "poll.start", target: p.question } });
  });
}

export async function endPollAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/polls", async () => {
    await prisma.poll.updateMany({ where: { id, guildId, status: "open" }, data: { endsAt: new Date() } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "poll.end", target: id } });
  });
}

export async function saveRoleMenuAction(guildId: string, id: string | null, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/roles", async () => {
    const m = await saveRoleMenu(guildId, id, { name: str(fd, "name", 60), description: str(fd, "description", 300), roleIds: fd.getAll("roleIds").map(String), maxPick: num(fd, "maxPick") });
    const channelId = str(fd, "channelId", 25);
    if (channelId && channelId !== m.channelId) await requestRoleMenuPost(guildId, m.id, channelId);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "roles.menu", target: m.name } });
  });
}

export async function deleteRoleMenuAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/roles", async () => {
    await prisma.roleMenu.deleteMany({ where: { id, guildId } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "roles.menu_delete", target: id } });
  });
}

export async function saveReferralAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/rewards", async () => {
    await saveReferralSettings(guildId, { enabled: fd.get("enabled") === "on", currencyId: str(fd, "currencyId", 40) || null, ownerReward: num(fd, "ownerReward"), newReward: num(fd, "newReward"), maxAgeDays: num(fd, "maxAgeDays"), requireLink: fd.get("requireLink") === "on" });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "referral.settings" } });
  });
}

export async function saveBountyAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/rewards", async () => {
    await saveBountySettings(guildId, { enabled: fd.get("enabled") === "on", minAmount: num(fd, "minAmount"), expiryDays: num(fd, "expiryDays"), channelId: str(fd, "channelId", 25) || null });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "bounty.settings" } });
  });
}

export async function createVoucherAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/rewards", async () => {
    const v = await createVoucher(guildId, session.userId, { code: str(fd, "code", 24), currencyId: str(fd, "currencyId", 40) || null, amount: num(fd, "amount"), roleId: str(fd, "roleId", 25) || null, maxUses: num(fd, "maxUses") || 1, days: num(fd, "days") || null });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "voucher.create", target: v.code } });
  });
}

export async function deleteVoucherAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/rewards", async () => {
    await prisma.voucher.deleteMany({ where: { id, guildId } });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "voucher.delete", target: id } });
  });
}

export async function savePassAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/pass", async () => {
    await savePassSettings(guildId, {
      enabled: fd.get("enabled") === "on",
      seasonName: str(fd, "seasonName", 40),
      tiers: num(fd, "tiers"),
      xpPerTier: num(fd, "xpPerTier"),
      xpKill: num(fd, "xpKill"),
      xpPveKill: num(fd, "xpPveKill"),
      xpDaily: num(fd, "xpDaily"),
      xpGame: num(fd, "xpGame"),
      currencyId: str(fd, "currencyId", 40) || null,
      vipRoleId: str(fd, "vipRoleId", 25) || null,
      vipUrl: str(fd, "vipUrl", 300) || null,
      vipPrice: str(fd, "vipPrice", 20) || null,
    });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "pass.settings" } });
  });
}

export async function savePassRewardsAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/pass", async () => {
    const rows = [];
    for (let tier = 1; tier <= 100; tier++)
      for (const track of ["free", "vip"])
        if (fd.has(`${track}-amount-${tier}`)) rows.push({ tier, track, amount: num(fd, `${track}-amount-${tier}`), roleId: str(fd, `${track}-role-${tier}`, 25) || null });
    const n = await savePassRewards(guildId, rows);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "pass.rewards", target: String(n) } });
  });
}

export async function newSeasonAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/pass", async () => {
    const s = await startNewSeason(guildId, str(fd, "name", 40));
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "pass.season", target: s.seasonName } });
  });
}

export async function savePartnersAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/partners", async () => {
    await savePartnerSettings(guildId, { open: fd.get("open") === "on", inboxChannelId: str(fd, "inboxChannelId", 25) || null, announceChannelId: str(fd, "announceChannelId", 25) || null, minMembers: num(fd, "minMembers"), inviteUrl: str(fd, "inviteUrl", 100) || null });
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "partner.settings" } });
  });
}

export async function endPartnershipAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, "/partners", async () => {
    await endPartnership(id, guildId);
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "partner.end", target: id } });
  });
}

const NET = "/networks";
const netAudit = (guildId: string, actorId: string, action: string, target?: string) => prisma.auditLog.create({ data: { guildId, actorId, action, target } });

export async function createNetworkAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, NET, async () => {
    const n = await createNetwork({ ownerGuildId: guildId, name: str(fd, "name", 40), currencyName: str(fd, "currencyName", 32), emoji: str(fd, "emoji", 32), localCurrencyId: str(fd, "localCurrencyId", 40), rate: num(fd, "rate") });
    await netAudit(guildId, session.userId, "network.create", n.name);
  });
}

export async function inviteNetworkAction(guildId: string, networkId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, NET, async () => {
    const m = await inviteToNetwork(networkId, guildId, str(fd, "target", 25), session.userId);
    await netAudit(guildId, session.userId, "network.invite", m.guildId);
  });
}

export async function voteNetworkAction(guildId: string, memberId: string, approve: boolean) {
  const { session } = await requireGuild(guildId);
  await run(guildId, NET, async () => {
    const m = await voteOnInvite(memberId, guildId, approve);
    await netAudit(guildId, session.userId, approve ? "network.approve" : "network.block", m.guildId);
  });
}

export async function acceptNetworkAction(guildId: string, memberId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, NET, async () => {
    await acceptNetworkInvite(memberId, guildId, str(fd, "localCurrencyId", 40), num(fd, "rate"));
    await netAudit(guildId, session.userId, "network.join", memberId);
  });
}

export async function declineNetworkAction(guildId: string, memberId: string) {
  const { session } = await requireGuild(guildId);
  await run(guildId, NET, async () => {
    await declineNetworkInvite(memberId, guildId);
    await netAudit(guildId, session.userId, "network.decline", memberId);
  });
}

export async function leaveNetworkAction(guildId: string, networkId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, NET, async () => {
    if (str(fd, "confirm", 10).toUpperCase() !== "LEAVE") throw new UserError("confirm", "Type LEAVE to confirm.");
    const r = await leaveNetwork(networkId, guildId);
    await netAudit(guildId, session.userId, "network.leave", `${networkId} (${r.players} players converted)`);
  });
}

export async function renameNetworkAction(guildId: string, networkId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  await run(guildId, NET, async () => {
    await renameNetworkCurrency(networkId, guildId, { name: str(fd, "name", 32), emoji: str(fd, "emoji", 32) });
    await netAudit(guildId, session.userId, "network.rename", networkId);
  });
}
