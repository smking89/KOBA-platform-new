/** Claims, listings and orders against a real database. Skipped when TEST_DATABASE_URL is not set. */
import { beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
const run = url ? describe : describe.skip;

run("marketplace", async () => {
  const { prisma } = await import("../src/db");
  const m = await import("../src/market");
  const owner = "seller-1";
  const sent: string[] = [];
  const fakeRcon = (reply = "") => () => ({ send: async (c: string) => (sent.push(c), c === "serverinfo" ? '{"Hostname":"KOBA Test"}' : reply), close: () => undefined });
  const kit = { name: "Raider", items: [{ shortname: "rifle.ak", amount: 1, condition: 1, container: "Belt" as const, slot: 0 }] };

  const guildId = "market-guild-1";
  let serverId = "";

  beforeEach(async () => {
    sent.length = 0;
    await prisma.serverClaim.deleteMany({ where: { ownerId: owner } });
    await prisma.marketSeller.deleteMany({ where: { id: owner } });
    await prisma.guild.deleteMany({ where: { id: guildId } });
    const { encryptSecret } = await import("../src/crypto");
    await prisma.guild.create({ data: { id: guildId, name: "Owner's Discord" } });
    serverId = (await prisma.gameServer.create({ data: { guildId, name: "KOBA Test", host: "1.2.3.4", rconPort: 28016, rconPasswordEnc: encryptSecret("pw") } })).id;
  });

  it("claims a server through Discord: only from a Discord server the user manages with KOBAbot in it", async () => {
    expect((await m.claimableServers([guildId])).map((x) => x.id)).toEqual([serverId]);
    expect(await m.claimableServers([])).toEqual([]);
    await expect(m.claimServer({ ownerId: owner, serverId, managedGuildIds: [] })).rejects.toThrow(/Discord server you own or manage/);
    await expect(m.claimServer({ ownerId: owner, serverId, managedGuildIds: ["someone-elses-guild"] })).rejects.toThrow(/Discord server you own or manage/);
    const c = await m.claimServer({ ownerId: owner, serverId, managedGuildIds: [guildId] });
    expect(c).toMatchObject({ serverId, guildId, host: "1.2.3.4", rconPort: 28016, hostname: "KOBA Test" });
    expect(c.verifiedAt).not.toBeNull();
    expect(sent).toEqual([]); // nothing is said in game
    // Claiming again updates the same claim.
    expect((await m.claimServer({ ownerId: owner, serverId, managedGuildIds: [guildId] })).id).toBe(c.id);
  });

  it("lists kits with up to 4 hashtags and tags, hidden until payouts work, then delivers and retries", async () => {
    await expect(m.createListing(owner, { claimId: "not-claimed", title: "Raider kit", description: "", kit, priceCents: 499, hashtags: "#pvp", tags: [] })).rejects.toThrow(/Claim the server/);
    const c = await m.claimServer({ ownerId: owner, serverId, managedGuildIds: [guildId] });
    const seller = await m.ensureSeller(owner, "Koba Shop!");
    expect(seller.handle).toBe("kobashop");
    await expect(m.createListing(owner, { claimId: c.id, title: "Raider kit", description: "", kit, priceCents: 499, hashtags: "#a1 #b2 #c3 #d4 #e5", tags: [] })).rejects.toThrow(/at most 4/);
    const l = await m.createListing(owner, { claimId: c.id, title: "Raider kit", description: "AK and ammo", kit, priceCents: 499, hashtags: "#PvP, raid", tags: ["user:Bob", "shop:kobashop", "clan:wolves"] });
    expect(l).toMatchObject({ status: "hidden", hashtags: ["pvp", "raid"] });
    expect(await m.searchListings({ hashtag: "pvp" })).toHaveLength(0);
    await prisma.marketSeller.update({ where: { id: owner }, data: { payoutsEnabled: true, stripeAccountId: `acct_${owner}` } });
    await prisma.marketListing.update({ where: { id: l.id }, data: { status: "live" } });
    expect((await m.searchListings({ hashtag: "#PVP" })).map((x) => x.id)).toContain(l.id);
    expect((await m.searchListings({ tag: { kind: "clan", handle: "Wolves" } })).map((x) => x.id)).toContain(l.id);
    await m.removeTag(l.id, "clan", "wolves");
    expect((await m.searchListings({ tag: { kind: "clan", handle: "wolves" } })).map((x) => x.id)).not.toContain(l.id);

    const transfers: unknown[] = [];
    const refunds: unknown[] = [];
    const fakeStripe = {
      cartCheckout: async (i: { checkoutId: string }) => ({ id: `cs_${i.checkoutId}`, url: "https://checkout.stripe.com/x" }),
      chargeOf: async () => "ch_1",
      transfer: async (t: unknown) => (transfers.push(t), { id: `tr_${transfers.length}` }),
      partialRefund: async (...a: unknown[]) => (refunds.push(a), { id: "re_1" }),
      refund: async () => ({ id: "re_1" }),
    } as never;
    await expect(m.startOrder(l.id, "<bad>", { success: "s", cancel: "c" }, fakeStripe)).rejects.toThrow(/gamertag/);
    await expect(m.startCheckout([], "Buyer One", { success: "s", cancel: "c" }, fakeStripe)).rejects.toThrow(/empty/);
    await expect(m.startCheckout([l.id, "nope"], "Buyer One", { success: "s", cancel: "c" }, fakeStripe)).rejects.toThrow(/aren't for sale/);
    const { checkout } = await m.startOrder(l.id, "Buyer One", { success: "https://k/{CHECKOUT}", cancel: "https://k" }, fakeStripe);
    expect(checkout.amountCents).toBe(499);
    const paid = await m.markCheckoutPaid(`cs_${checkout.id}`, "pi_1", fakeStripe);
    expect(paid).toHaveLength(1);
    expect(await m.markCheckoutPaid(`cs_${checkout.id}`, "pi_1", fakeStripe)).toHaveLength(0);
    const order = await prisma.marketOrder.findUniqueOrThrow({ where: { id: paid[0]!.id } });
    expect(order.feeCents).toBe(50);
    // The buyer is offline: kept for a retry.
    const offline = await m.deliverOrder(order.id, { connect: () => ({ send: async () => "Player not found", close: () => undefined }), stripe: fakeStripe });
    expect(offline).toMatchObject({ status: "paid", attempts: 1 });
    sent.length = 0;
    const done = await m.deliverOrder(order.id, { connect: fakeRcon("Gave kit"), stripe: fakeStripe });
    expect(done?.status).toBe("delivered");
    expect(sent).toEqual(['kit givetoplayer "Raider" "Buyer One"']);
    expect((await prisma.marketListing.findUniqueOrThrow({ where: { id: l.id } })).sales).toBe(1);
    // The seller is paid their share (price minus KOBA's fee) from the buyer's charge, once.
    expect(transfers).toEqual([{ amountCents: 449, currency: order.currency, destination: `acct_${owner}`, sourceCharge: "ch_1", group: checkout.id, orderId: order.id }]);
    expect((await prisma.marketOrder.findUniqueOrThrow({ where: { id: order.id } })).transferId).toBe("tr_1");
    expect(await m.ordersToPayOut()).toHaveLength(0);
    expect(refunds).toHaveLength(0);
  });
});
