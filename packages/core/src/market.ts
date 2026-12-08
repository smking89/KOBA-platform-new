import { emitSellerEvent } from "./developer";
import { checkUpload } from "./uploads";
import { createHash, randomInt } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { decryptSecret, encryptSecret } from "./crypto";
import { prisma } from "./db";
import { UserError } from "./errors";
import { getItem } from "./items";
import { KitRconError, resolvePublicHost } from "./kit-rcon";
import { type Kit, checkKit, giveKitToPlayerCommand } from "./kits";
import { notify } from "./messages";
import { sayCommand } from "./moderation";
import { WebRcon } from "./rcon";
import { createStripe, platformFeeCents } from "./stripe";

/**
 * The public KOBA marketplace: one place for every server's kits.
 * Owners claim a server (RCON + a code shown in game chat), connect Stripe, and list kits.
 * Buyers need no account: they pay through Stripe Checkout and type the gamertag to deliver to.
 */

// ---------- server claims ----------

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const hash = (s: string) => createHash("sha256").update(s.trim().toUpperCase()).digest("hex");
const CLAIM_MINUTES = 15;

type Connect = (o: { host: string; port: number; password: string }) => { send(cmd: string): Promise<string>; close(): void };
const defaultConnect: Connect = (o) => new WebRcon({ host: o.host, port: o.port, password: o.password, timeoutMs: 8000 });

export function newClaimCode(): string {
  return Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}

/**
 * Step 1: checks the RCON details work, then says a one-time code in game chat.
 * The password is kept encrypted while the claim waits, and wiped if it is never confirmed.
 */
export async function startClaim(
  input: { ownerId: string; host: string; port: number; password: string },
  opts: { connect?: Connect; allowPrivate?: boolean; code?: string; now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  await prisma.serverClaim.deleteMany({ where: { verifiedAt: null, codeExpires: { lt: now } } });
  const port = Math.trunc(Number(input.port));
  if (!Number.isFinite(port) || port < 1024 || port > 65535) throw new UserError("port", "Enter the WebRCON port (1024 to 65535).");
  if (!input.password || input.password.length > 128) throw new UserError("password", "Enter the WebRCON password.");
  const recent = await prisma.serverClaim.count({ where: { ownerId: input.ownerId, createdAt: { gt: new Date(now.getTime() - 3600_000) }, verifiedAt: null } });
  if (recent >= 5) throw new UserError("slow_down", "Too many claim attempts. Try again in an hour.");
  let ip: string;
  try {
    ip = await resolvePublicHost(input.host, { allowPrivate: opts.allowPrivate });
  } catch (e) {
    throw new UserError("host", e instanceof KitRconError ? e.message : "That address can't be reached.");
  }
  const rcon = (opts.connect ?? defaultConnect)({ host: ip, port, password: input.password });
  const code = opts.code ?? newClaimCode();
  let hostname = "";
  try {
    const info = await rcon.send("serverinfo");
    try {
      hostname = String((JSON.parse(info) as { Hostname?: string }).Hostname ?? "").slice(0, 120);
    } catch {
      hostname = "";
    }
    await rcon.send(sayCommand(`KOBA server claim code: ${code}`));
  } catch {
    throw new UserError("rcon", "KOBA couldn't reach the server with those details. Check the address, WebRCON port and password.");
  } finally {
    rcon.close();
  }
  const host = input.host.trim().toLowerCase();
  const data = { hostname, rconPasswordEnc: encryptSecret(input.password), codeHash: hash(code), codeExpires: new Date(now.getTime() + CLAIM_MINUTES * 60_000), attempts: 0 };
  return prisma.serverClaim.upsert({
    where: { host_rconPort_ownerId: { host, rconPort: port, ownerId: input.ownerId } },
    create: { ownerId: input.ownerId, host, rconPort: port, ...data },
    update: data,
  });
}

/** Step 2: the owner types the code they saw in game. */
export async function verifyClaim(ownerId: string, claimId: string, code: string, now = new Date()) {
  const claim = await prisma.serverClaim.findFirst({ where: { id: claimId, ownerId } });
  if (!claim) throw new UserError("no_claim", "That claim has expired. Start again.");
  if (claim.verifiedAt) return claim;
  if (!claim.codeHash || !claim.codeExpires || claim.codeExpires < now) throw new UserError("expired", "That code has expired. Send a new one.");
  if (claim.attempts >= 5) throw new UserError("attempts", "Too many wrong codes. Send a new one.");
  if (hash(code) !== claim.codeHash) {
    await prisma.serverClaim.update({ where: { id: claim.id }, data: { attempts: { increment: 1 } } });
    throw new UserError("wrong", "That code doesn't match. Check game chat and try again.");
  }
  return prisma.serverClaim.update({ where: { id: claim.id }, data: { verifiedAt: now, codeHash: null, codeExpires: null, attempts: 0 } });
}

// ---------- sellers ----------

export const HANDLE = /^[a-z0-9_]{3,24}$/;

export async function ensureSeller(id: string, name: string) {
  const existing = await prisma.marketSeller.findUnique({ where: { id } });
  if (existing) return existing;
  const base = name.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || "shop";
  let handle = base.length >= 3 ? base : `${base}shop`;
  for (let n = 2; await prisma.marketSeller.findUnique({ where: { handle } }); n++) handle = `${base}${n}`.slice(0, 24);
  return prisma.marketSeller.create({ data: { id, handle, name: name.slice(0, 48) } });
}

// ---------- hashtags and tags ----------

export const MAX_HASHTAGS = 4;
export const MAX_TAGS = 10;
export type TagKind = "user" | "shop" | "clan";

/** "#PvP, starter #VIP" → ["pvp","starter","vip"]. Throws past 4. */
export function parseHashtags(raw: string | string[]): string[] {
  const parts = (Array.isArray(raw) ? raw : raw.split(/[\s,]+/)).map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean);
  const tags = [...new Set(parts)];
  for (const t of tags) if (!/^[a-z0-9_]{2,24}$/.test(t)) throw new UserError("hashtag", `#${t} isn't a valid hashtag. Use 2 to 24 letters, numbers or _.`);
  if (tags.length > MAX_HASHTAGS) throw new UserError("hashtags", `Use at most ${MAX_HASHTAGS} hashtags.`);
  return tags;
}

/** "user:koba, shop:raidstore" → tags. The editor sends this shape from its chips. */
export function parseTags(raw: string[]): { kind: TagKind; handle: string }[] {
  const out = new Map<string, { kind: TagKind; handle: string }>();
  for (const r of raw) {
    const [kind, handle = ""] = r.split(":");
    if (kind !== "user" && kind !== "shop" && kind !== "clan") continue;
    const h = handle.trim().replace(/^@/, "").toLowerCase();
    if (!/^[\p{L}\p{N} _.\-]{2,32}$/u.test(h)) throw new UserError("tag", `@${h} isn't a valid tag.`);
    out.set(`${kind}:${h}`, { kind, handle: h });
  }
  if (out.size > MAX_TAGS) throw new UserError("tags", `Tag at most ${MAX_TAGS} users, shops or clans.`);
  return [...out.values()];
}

/** Tag suggestions as the seller types: linked gamertags (users) and marketplace shops. Clans join once clans ship. */
export async function suggestTags(query: string) {
  const q = query.trim().replace(/^@/, "");
  if (q.length < 2) return [];
  const [users, shops] = await Promise.all([
    prisma.playerLink.findMany({ where: { gamertag: { startsWith: q, mode: "insensitive" } }, select: { gamertag: true }, distinct: ["gamertag"], take: 6 }),
    prisma.marketSeller.findMany({ where: { OR: [{ handle: { startsWith: q.toLowerCase() } }, { name: { startsWith: q, mode: "insensitive" } }] }, select: { handle: true, name: true }, take: 6 }),
  ]);
  return [
    ...users.map((u) => ({ kind: "user" as const, handle: u.gamertag.toLowerCase(), label: u.gamertag })),
    ...shops.map((s) => ({ kind: "shop" as const, handle: s.handle, label: s.name })),
  ];
}

// ---------- listings ----------

export interface ListingInput {
  claimId: string;
  title: string;
  description: string;
  kit: Kit;
  priceCents: number;
  currency?: string;
  hashtags: string | string[];
  tags: string[];
}

export async function createListing(sellerId: string, input: ListingInput) {
  const claim = await prisma.serverClaim.findFirst({ where: { id: input.claimId, ownerId: sellerId, verifiedAt: { not: null } } });
  if (!claim) throw new UserError("claim", "Claim the server first, so buyers know the kit comes from you.");
  const seller = await prisma.marketSeller.findUnique({ where: { id: sellerId } });
  if (!seller) throw new UserError("seller", "Set up your shop first.");
  const problem = checkKit(input.kit, (s) => !!getItem(s));
  if (problem) throw new UserError("kit", problem);
  const title = input.title.trim();
  if (title.length < 3 || title.length > 80) throw new UserError("title", "Give the listing a title of 3 to 80 characters.");
  const priceCents = Math.round(input.priceCents);
  if (!Number.isFinite(priceCents) || priceCents < 99 || priceCents > 50_000) throw new UserError("price", "Prices are from 0.99 to 500.00.");
  const hashtags = parseHashtags(input.hashtags);
  const tags = parseTags(input.tags);
  return prisma.marketListing.create({
    data: {
      sellerId,
      claimId: claim.id,
      title,
      description: input.description.trim().slice(0, 2000),
      kitName: input.kit.name.trim(),
      items: input.kit.items as unknown as Prisma.InputJsonValue,
      priceCents,
      currency: (input.currency ?? "usd").toLowerCase(),
      hashtags,
      // Listings stay hidden until the seller can be paid.
      status: seller.payoutsEnabled ? "live" : "hidden",
      tags: { create: tags },
    },
  });
}

/** A tagged user or shop removes a tag they don't want. */
export async function removeTag(listingId: string, kind: TagKind, handle: string) {
  return prisma.marketTag.updateMany({ where: { listingId, kind, handle: handle.toLowerCase() }, data: { removed: true } });
}

export type ListingSort = "top" | "new" | "price";

export async function searchListings(opts: { q?: string; hashtag?: string; tag?: { kind: TagKind; handle: string }; sort?: ListingSort; take?: number; skip?: number } = {}) {
  const where: Prisma.MarketListingWhereInput = { status: "live" };
  if (opts.hashtag) where.hashtags = { has: opts.hashtag.replace(/^#/, "").toLowerCase() };
  if (opts.q?.trim()) where.OR = [{ title: { contains: opts.q.trim(), mode: "insensitive" } }, { description: { contains: opts.q.trim(), mode: "insensitive" } }, { kitName: { contains: opts.q.trim(), mode: "insensitive" } }];
  if (opts.tag) where.tags = { some: { kind: opts.tag.kind, handle: opts.tag.handle.toLowerCase(), removed: false } };
  const take = Math.min(60, opts.take ?? 24);
  const include = { seller: { select: { handle: true, name: true } }, claim: { select: { hostname: true } }, tags: { where: { removed: false } } } as const;
  if (opts.sort === "new" || opts.sort === "price") {
    return prisma.marketListing.findMany({ where, include, omit: { cover: true, autoImage: true }, orderBy: opts.sort === "new" ? { createdAt: "desc" } : { priceCents: "asc" }, take, skip: opts.skip });
  }
  // Top: by the ranking engine's stored score (new listings without one yet come after, newest first).
  const listings = await prisma.marketListing.findMany({ where, include, omit: { cover: true, autoImage: true }, orderBy: { createdAt: "desc" }, take: 500 });
  const scores = await prisma.rankScore.findMany({ where: { entityType: "listing", entityId: { in: listings.map((l) => l.id) } } });
  const by = new Map(scores.map((s) => [s.entityId, s]));
  return listings
    .filter((l) => !by.get(l.id)?.held)
    .sort((a, b) => (by.get(b.id)?.score ?? -1) - (by.get(a.id)?.score ?? -1))
    .slice(opts.skip ?? 0, (opts.skip ?? 0) + take);
}

// ---------- orders ----------

export const GAMERTAG = /^[\p{L}\p{N} _.\-]{2,32}$/u;

/** Buy now: a cart of one kit. */
export async function startOrder(listingId: string, gamertag: string, urls: { success: string; cancel: string }, stripe = createStripe()) {
  return startCheckout([listingId], gamertag, urls, stripe);
}

export const MAX_CART = 10;

/**
 * Starts a Stripe Checkout for a cart of kits, from one or more sellers, delivered to one gamertag.
 * KOBA takes the payment; each seller gets their share by transfer once their kit is delivered.
 */
export async function startCheckout(listingIds: string[], gamertag: string, urls: { success: string; cancel: string }, stripe = createStripe()) {
  const tag = gamertag.trim();
  if (!GAMERTAG.test(tag)) throw new UserError("gamertag", "Enter your gamertag exactly as it shows in game.");
  const ids = [...new Set(listingIds)].slice(0, MAX_CART);
  if (!ids.length) throw new UserError("empty", "Your cart is empty.");
  const listings = await prisma.marketListing.findMany({ where: { id: { in: ids }, status: "live" }, include: { seller: true }, omit: { cover: true, autoImage: true } });
  if (listings.length !== ids.length) throw new UserError("gone", "Some kits in your cart aren't for sale any more. Remove them and try again.");
  const bad = listings.find((l) => !l.seller.stripeAccountId || !l.seller.payoutsEnabled);
  if (bad) throw new UserError("seller", `${bad.title} can't be bought right now.`);
  const currency = listings[0]!.currency;
  if (listings.some((l) => l.currency !== currency)) throw new UserError("currency", "Kits in one checkout must use the same currency.");
  const amount = listings.reduce((n, l) => n + l.priceCents, 0);
  const checkout = await prisma.marketCheckout.create({
    data: {
      gamertag: tag,
      currency,
      amountCents: amount,
      orders: { create: listings.map((l) => ({ listingId: l.id, gamertag: tag, amountCents: l.priceCents, feeCents: platformFeeCents(l.priceCents), currency })) },
    },
  });
  const session = await stripe.cartCheckout({
    lines: listings.map((l) => ({ name: l.title, description: `Kit "${l.kitName}" delivered to ${tag}`, amountCents: l.priceCents })),
    currency,
    checkoutId: checkout.id,
    successUrl: urls.success.replace("{CHECKOUT}", checkout.id),
    cancelUrl: urls.cancel,
  });
  await prisma.marketCheckout.update({ where: { id: checkout.id }, data: { stripeSessionId: session.id } });
  return { checkout, url: session.url };
}

/** Stripe said a cart is paid. Safe to call twice. Returns the orders to deliver. */
export async function markCheckoutPaid(sessionId: string, paymentIntent: string | null, stripe = createStripe()) {
  const charge = paymentIntent ? await stripe.chargeOf(paymentIntent).catch(() => null) : null;
  const r = await prisma.marketCheckout.updateMany({ where: { stripeSessionId: sessionId, status: "pending" }, data: { status: "paid", stripePaymentIntent: paymentIntent, stripeCharge: charge } });
  if (!r.count) return [];
  const c = await prisma.marketCheckout.findUnique({ where: { stripeSessionId: sessionId } });
  if (!c) return [];
  await prisma.marketOrder.updateMany({ where: { checkoutId: c.id, status: "pending" }, data: { status: "paid", stripePaymentIntent: paymentIntent } });
  const paid = await prisma.marketOrder.findMany({ where: { checkoutId: c.id, status: "paid" }, include: { listing: { select: { sellerId: true } } } });
  for (const o of paid) await emitSellerEvent(o.listing.sellerId, "market.order", { orderId: o.id, listingId: o.listingId, gamertag: o.gamertag, amountCents: o.amountCents, currency: o.currency });
  return paid.map((o) => ({ id: o.id }));
}

/** Pays the seller of a delivered cart order. Retried by the bot until it works. */
export async function payOutOrder(orderId: string, stripe = createStripe()) {
  const o = await prisma.marketOrder.findUnique({ where: { id: orderId }, include: { checkout: true, listing: { include: { seller: true } } } });
  if (!o || o.status !== "delivered" || !o.checkout || o.transferId) return o;
  const charge = o.checkout.stripeCharge ?? (o.checkout.stripePaymentIntent ? await stripe.chargeOf(o.checkout.stripePaymentIntent) : null);
  if (!charge || !o.listing.seller.stripeAccountId) throw new Error("No charge or seller account yet.");
  const t = await stripe.transfer({ amountCents: o.amountCents - o.feeCents, currency: o.currency, destination: o.listing.seller.stripeAccountId, sourceCharge: charge, group: o.checkout.id, orderId: o.id });
  return prisma.marketOrder.update({ where: { id: o.id }, data: { transferId: t.id } });
}

/** Delivered cart orders whose seller hasn't been paid yet. */
export function ordersToPayOut(limit = 20) {
  return prisma.marketOrder.findMany({ where: { status: "delivered", checkoutId: { not: null }, transferId: null }, take: limit, select: { id: true } });
}

/** Stripe said the checkout is paid. Safe to call twice: only the first call moves the order on. */
export async function markOrderPaid(sessionId: string, paymentIntent: string | null) {
  const r = await prisma.marketOrder.updateMany({ where: { stripeSessionId: sessionId, status: "pending" }, data: { status: "paid", stripePaymentIntent: paymentIntent } });
  return r.count > 0 ? prisma.marketOrder.findUnique({ where: { stripeSessionId: sessionId } }) : null;
}

const MAX_DELIVERY_TRIES = 12;

/**
 * Gives the kit to the buyer over the seller's RCON. Players usually have to be online, so a failed
 * try is retried (the bot calls this every few minutes); after 12 tries the buyer is refunded.
 */
export async function deliverOrder(orderId: string, opts: { connect?: Connect; stripe?: ReturnType<typeof createStripe> } = {}) {
  const order = await prisma.marketOrder.findUnique({ where: { id: orderId }, include: { listing: { include: { claim: true } } } });
  if (!order || order.status !== "paid") return order;
  const claimed = await prisma.marketOrder.updateMany({ where: { id: order.id, status: "paid", attempts: order.attempts }, data: { attempts: { increment: 1 } } });
  if (!claimed.count) return order; // another worker has it
  const { claim } = order.listing;
  try {
    if (!claim.rconPasswordEnc || !claim.verifiedAt) throw new Error("The seller's server is no longer claimed.");
    const ip = await resolvePublicHost(claim.host);
    const rcon = (opts.connect ?? defaultConnect)({ host: ip, port: claim.rconPort, password: decryptSecret(claim.rconPasswordEnc) });
    try {
      const out = await rcon.send(giveKitToPlayerCommand(order.listing.kitName, order.gamertag));
      if (/not found|no player|unknown|invalid|offline/i.test(out)) throw new Error(out.slice(0, 200));
    } finally {
      rcon.close();
    }
    const done = await prisma.marketOrder.update({ where: { id: order.id }, data: { status: "delivered", deliveredAt: new Date(), lastError: null } });
    if (order.checkoutId) await payOutOrder(order.id, opts.stripe).catch(() => null); // retried by the bot if it fails
    await prisma.marketListing.update({ where: { id: order.listingId }, data: { sales: { increment: 1 } } });
    // Tell the Discord that runs this server, if it uses KOBAbot.
    const servers = await prisma.gameServer.findMany({ where: { host: claim.host, rconPort: claim.rconPort }, select: { id: true, guildId: true } });
    for (const s of servers) {
      await notify(s.guildId, "kit.purchased", { PlayerName: order.gamertag, KitName: order.listing.kitName, Price: money(order.amountCents, order.currency) }, { serverIds: [s.id] }).catch(() => null);
    }
    return done;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (order.attempts + 1 >= MAX_DELIVERY_TRIES && order.stripePaymentIntent) {
      const stripe = opts.stripe ?? createStripe();
      if (order.checkoutId) await stripe.partialRefund(order.stripePaymentIntent, order.amountCents, order.id);
      else await stripe.refund(order.stripePaymentIntent);
      return prisma.marketOrder.update({ where: { id: order.id }, data: { status: "refunded", lastError: message } });
    }
    return prisma.marketOrder.update({ where: { id: order.id }, data: { lastError: message } });
  }
}

/** Orders waiting for delivery, for the retry loop. */
export function ordersToDeliver(limit = 20) {
  return prisma.marketOrder.findMany({ where: { status: "paid" }, orderBy: { createdAt: "asc" }, take: limit, select: { id: true } });
}

export function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

/** A seller's cover picture for a listing: scanned, re-encoded to PNG, shown on cards. */
export async function setListingCover(sellerId: string, listingId: string, bytes: Uint8Array, filename: string) {
  const listing = await prisma.marketListing.findFirst({ where: { id: listingId, sellerId }, select: { id: true } });
  if (!listing) throw new UserError("no_listing", "That listing isn't yours.");
  const checked = await checkUpload({ guildId: null, userId: sellerId, source: "web", purpose: "market-cover", filename }, bytes, "image");
  if (checked.kind !== "image") throw new UserError("cover_type", "Only pictures can be used.");
  await prisma.marketListing.update({ where: { id: listing.id }, data: { cover: new Uint8Array(checked.png), coverSha: checked.sha256 } });
}

export async function clearListingCover(sellerId: string, listingId: string) {
  await prisma.marketListing.updateMany({ where: { id: listingId, sellerId }, data: { cover: null, coverSha: null } });
}

export async function getListingCover(listingId: string) {
  const l = await prisma.marketListing.findUnique({ where: { id: listingId }, select: { cover: true, coverSha: true, status: true } });
  return l?.cover && l.status !== "removed" ? { png: l.cover, sha: l.coverSha ?? "" } : null;
}
