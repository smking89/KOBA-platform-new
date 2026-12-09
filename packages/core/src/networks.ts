import { prisma, type Tx } from "./db";
import { applyChange, isCurrencyActive } from "./economy";
import { UserError } from "./errors";

/**
 * Partner networks: servers that share one currency.
 *
 * - A network's own currency lives on a hidden guild row ("network:<id>"), so it outlives any member.
 * - Each active member gets a copy of that currency (Currency.networkId + walletCurrencyId). Shops,
 *   games, /pay and balances use the copy like any other currency, but every copy reads and writes
 *   the same wallet, so a player has one network balance in every member server.
 * - Each member links one of its own currencies at a rate (that many local = 1 network coin), used to
 *   exchange and to convert back when the server leaves.
 * - New servers join only after every active member approves and the new server accepts.
 * - A server can be in several networks; each has its own currency, so nothing mixes.
 * - When a server leaves, what its players gained there (up to their balance) converts back to its
 *   local currency, and its copy is archived.
 */

const homeGuild = (networkId: string) => `network:${networkId}`;
const snowflake = (v: string) => (/^\d{5,25}$/.test(v.trim()) ? v.trim() : null);

export async function createNetwork(input: { ownerGuildId: string; name: string; currencyName: string; emoji?: string; localCurrencyId: string; rate: number }) {
  const name = input.name.trim().slice(0, 40);
  const currencyName = input.currencyName.trim().slice(0, 32);
  if (name.length < 2 || currencyName.length < 2) throw new UserError("name", "Give the network and its currency a name.");
  return prisma.$transaction(async (tx) => {
    const net = await tx.partnerNetwork.create({ data: { name, ownerGuildId: input.ownerGuildId, currencyId: "pending" } });
    await tx.guild.create({ data: { id: homeGuild(net.id), name: `Network: ${name}` } });
    const cur = await tx.currency.create({ data: { guildId: homeGuild(net.id), name: currencyName, emoji: (input.emoji ?? "🪙").slice(0, 32) } });
    await tx.partnerNetwork.update({ where: { id: net.id }, data: { currencyId: cur.id } });
    await tx.networkMember.create({ data: { networkId: net.id, guildId: input.ownerGuildId, status: "approved", approvals: [input.ownerGuildId] } });
    await activate(tx, net.id, input.ownerGuildId, input.localCurrencyId, input.rate);
    return tx.partnerNetwork.findUniqueOrThrow({ where: { id: net.id } });
  });
}

async function activate(tx: Tx, networkId: string, guildId: string, localCurrencyId: string, rate: number) {
  const net = await tx.partnerNetwork.findUniqueOrThrow({ where: { id: networkId } });
  const home = await tx.currency.findUniqueOrThrow({ where: { id: net.currencyId } });
  const local = await tx.currency.findFirst({ where: { id: localCurrencyId, guildId } });
  if (!local || local.networkId) throw new UserError("local", "Pick one of your own currencies to link.");
  const r = Math.round(rate);
  if (!Number.isFinite(r) || r < 1 || r > 1_000_000) throw new UserError("rate", "The rate must be a whole number from 1 up.");
  // Reuse an archived copy from an earlier membership, so old shop prices still point at it.
  const old = await tx.currency.findFirst({ where: { guildId, networkId } });
  if (!old && (await tx.currency.findFirst({ where: { guildId, name: home.name } }))) throw new UserError("name", `You already have a currency called ${home.name}. Rename it first.`);
  const mirror = old
    ? await tx.currency.update({ where: { id: old.id }, data: { archived: false, name: home.name, emoji: home.emoji } })
    : await tx.currency.create({ data: { guildId, name: home.name, emoji: home.emoji, color: home.color, networkId, walletCurrencyId: home.id, startingBalance: 0 } });
  await tx.networkMember.update({
    where: { networkId_guildId: { networkId, guildId } },
    data: { status: "active", localCurrencyId: local.id, rate: r, mirrorId: mirror.id, joinedAt: new Date(), leftAt: null },
  });
  return mirror;
}

const activeIds = async (tx: Tx | typeof prisma, networkId: string) => (await tx.networkMember.findMany({ where: { networkId, status: "active" }, select: { guildId: true } })).map((m) => m.guildId);

/** An active member invites another server. The inviter's approval counts at once. */
export async function inviteToNetwork(networkId: string, byGuildId: string, targetGuildId: string, by: string) {
  const target = snowflake(targetGuildId);
  if (!target) throw new UserError("target", "Type the other server's ID.");
  if (!(await prisma.guild.findUnique({ where: { id: target } }))) throw new UserError("missing", "That server doesn't use KOBAbot.");
  const members = await activeIds(prisma, networkId);
  if (!members.includes(byGuildId)) throw new UserError("member", "Only members can invite.");
  const existing = await prisma.networkMember.findUnique({ where: { networkId_guildId: { networkId, guildId: target } } });
  if (existing && ["invited", "approved", "active"].includes(existing.status)) throw new UserError("dupe", existing.status === "active" ? "They're already in the network." : "They're already invited.");
  const approvals = [byGuildId];
  const status = members.every((m) => approvals.includes(m)) ? "approved" : "invited";
  const data = { status, approvals, invitedBy: by, leftAt: null };
  return existing
    ? prisma.networkMember.update({ where: { id: existing.id }, data })
    : prisma.networkMember.create({ data: { networkId, guildId: target, ...data } });
}

/** A member server approves (or blocks) a pending invite. Every active member must approve. */
export async function voteOnInvite(memberId: string, voterGuildId: string, approve: boolean) {
  const inv = await prisma.networkMember.findUnique({ where: { id: memberId } });
  if (!inv || inv.status !== "invited") throw new UserError("gone", "That invite isn't waiting for approval.");
  const members = await activeIds(prisma, inv.networkId);
  if (!members.includes(voterGuildId)) throw new UserError("member", "Only members can approve.");
  if (!approve) return prisma.networkMember.update({ where: { id: inv.id }, data: { status: "declined" } });
  const approvals = [...new Set([...inv.approvals, voterGuildId])];
  return prisma.networkMember.update({ where: { id: inv.id }, data: { approvals, status: members.every((m) => approvals.includes(m)) ? "approved" : "invited" } });
}

/** The invited server says yes (after every member approved), linking its currency at its rate. */
export async function acceptNetworkInvite(memberId: string, guildId: string, localCurrencyId: string, rate: number) {
  return prisma.$transaction(async (tx) => {
    const inv = await tx.networkMember.findFirst({ where: { id: memberId, guildId } });
    if (!inv || inv.status !== "approved") throw new UserError("gone", inv?.status === "invited" ? "Every member hasn't approved yet." : "That invite isn't open.");
    return activate(tx, inv.networkId, guildId, localCurrencyId, rate);
  });
}

export async function declineNetworkInvite(memberId: string, guildId: string) {
  const r = await prisma.networkMember.updateMany({ where: { id: memberId, guildId, status: { in: ["invited", "approved"] } }, data: { status: "declined" } });
  if (!r.count) throw new UserError("gone", "That invite isn't open.");
}

/** Leaves a network. Players' network coins gained here (up to their balance) convert back to the local currency. */
export async function leaveNetwork(networkId: string, guildId: string) {
  return prisma.$transaction(async (tx) => {
    const m = await tx.networkMember.findUnique({ where: { networkId_guildId: { networkId, guildId } } });
    if (!m || m.status !== "active") throw new UserError("gone", "This server isn't in that network.");
    const net = await tx.partnerNetwork.findUniqueOrThrow({ where: { id: networkId } });
    const home = await tx.currency.findUniqueOrThrow({ where: { id: net.currencyId } });
    const local = m.localCurrencyId ? await tx.currency.findUnique({ where: { id: m.localCurrencyId } }) : null;
    const earned = await tx.networkEarning.findMany({ where: { networkId, guildId, net: { gt: 0 } } });
    let converted = 0;
    for (const e of earned) {
      const w = await tx.wallet.findUnique({ where: { currencyId_discordId: { currencyId: home.id, discordId: e.discordId } } });
      const amount = Math.min(e.net, w?.balance ?? 0);
      if (amount <= 0) continue;
      await applyChange(tx, home, e.discordId, -amount, "network_out", { refId: guildId });
      if (local && isCurrencyActive(local)) await applyChange(tx, local, e.discordId, amount * m.rate, "network_in", { refId: networkId }).catch(() => null);
      converted++;
    }
    await tx.networkEarning.deleteMany({ where: { networkId, guildId } });
    if (m.mirrorId) await tx.currency.update({ where: { id: m.mirrorId }, data: { archived: true } });
    await tx.networkMember.update({ where: { id: m.id }, data: { status: "left", leftAt: new Date() } });
    // The last member out closes the network: invites still waiting are dropped.
    const left = await activeIds(tx, networkId);
    if (left.length === 0) await tx.networkMember.updateMany({ where: { networkId, status: { in: ["invited", "approved"] } }, data: { status: "declined" } });
    // Pending invites no longer need this server's approval.
    else for (const inv of await tx.networkMember.findMany({ where: { networkId, status: "invited" } })) if (left.every((g) => inv.approvals.includes(g))) await tx.networkMember.update({ where: { id: inv.id }, data: { status: "approved" } });
    return { players: converted };
  });
}

/** Swaps coins in a member server: local → network (pay rate × n local) or network → local. */
export async function exchangeNetwork(networkId: string, guildId: string, discordId: string, direction: "in" | "out", networkCoins: number) {
  const n = Math.round(networkCoins);
  if (!Number.isFinite(n) || n < 1) throw new UserError("amount", "Type how many network coins.");
  return prisma.$transaction(async (tx) => {
    const m = await tx.networkMember.findUnique({ where: { networkId_guildId: { networkId, guildId } } });
    if (!m || m.status !== "active" || !m.mirrorId || !m.localCurrencyId) throw new UserError("gone", "This server isn't in that network.");
    const mirror = await tx.currency.findUniqueOrThrow({ where: { id: m.mirrorId } });
    const local = await tx.currency.findUniqueOrThrow({ where: { id: m.localCurrencyId } });
    if (!isCurrencyActive(local)) throw new UserError("inactive", `${local.name} is no longer active.`);
    if (direction === "in") {
      await applyChange(tx, local, discordId, -n * m.rate, "network_out", { refId: networkId });
      await applyChange(tx, mirror, discordId, n, "network_in", { refId: guildId });
    } else {
      await applyChange(tx, mirror, discordId, -n, "network_out", { refId: guildId });
      await applyChange(tx, local, discordId, n * m.rate, "network_in", { refId: networkId });
    }
    return { mirror, local, rate: m.rate, n };
  });
}

/** Networks this server is in, with members, and invites waiting on it. */
export async function networksFor(guildId: string) {
  const mine = await prisma.networkMember.findMany({ where: { guildId, status: { in: ["invited", "approved", "active"] } }, include: { network: { include: { members: true } } } });
  const ids = [...new Set(mine.flatMap((m) => m.network.members.map((x) => x.guildId)))];
  const names = new Map((await prisma.guild.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((g) => [g.id, g.name]));
  const currencies = new Map((await prisma.currency.findMany({ where: { id: { in: mine.map((m) => m.network.currencyId) } } })).map((c) => [c.id, c]));
  return mine.map((m) => ({
    member: m,
    network: m.network,
    currency: currencies.get(m.network.currencyId)!,
    members: m.network.members.filter((x) => x.status === "active").map((x) => ({ ...x, name: names.get(x.guildId) ?? x.guildId })),
    // Invites the members still have to approve or the new server has to accept.
    pending: m.network.members.filter((x) => x.status === "invited" || x.status === "approved").map((x) => ({ ...x, name: names.get(x.guildId) ?? x.guildId })),
  }));
}

/** Network balances for a player in this server (one per active network). */
export async function networkBalances(guildId: string, discordId: string) {
  const ms = await prisma.networkMember.findMany({ where: { guildId, status: "active" }, include: { network: true } });
  const out = [];
  for (const m of ms) {
    const home = await prisma.currency.findUnique({ where: { id: m.network.currencyId } });
    const local = m.localCurrencyId ? await prisma.currency.findUnique({ where: { id: m.localCurrencyId } }) : null;
    const w = home ? await prisma.wallet.findUnique({ where: { currencyId_discordId: { currencyId: home.id, discordId } } }) : null;
    if (home) out.push({ network: m.network, currency: home, local, rate: m.rate, balance: w?.balance ?? 0 });
  }
  return out;
}

/** The network owner renames the shared currency (every copy follows). */
export async function renameNetworkCurrency(networkId: string, ownerGuildId: string, input: { name: string; emoji: string }) {
  const net = await prisma.partnerNetwork.findUnique({ where: { id: networkId } });
  if (!net || net.ownerGuildId !== ownerGuildId) throw new UserError("owner", "Only the server that made the network can change its currency.");
  const name = input.name.trim().slice(0, 32);
  if (name.length < 2) throw new UserError("name", "Give it a name.");
  const emoji = input.emoji.trim().slice(0, 32) || "🪙";
  const copies = await prisma.currency.findMany({ where: { networkId } });
  for (const c of copies) if (await prisma.currency.findFirst({ where: { guildId: c.guildId, name, id: { not: c.id } } })) throw new UserError("name", `A member server already has a currency called ${name}.`);
  await prisma.$transaction([prisma.currency.update({ where: { id: net.currencyId }, data: { name, emoji } }), prisma.currency.updateMany({ where: { networkId }, data: { name, emoji } })]);
}
