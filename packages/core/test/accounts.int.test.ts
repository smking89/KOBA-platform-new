/** KOBA accounts without Discord. Skipped when TEST_DATABASE_URL is not set. */
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("KOBA accounts", async () => {
  const { prisma } = await import("../src/db");
  const a = await import("../src/accounts");
  const id = await import("../src/identity");
  const DISCORD = "900000000000000001";
  const OLD = "900000000000000002";
  const mail: string[] = [];
  const send = async (m: { text: string }) => (mail.push(m.text), { id: "x" });
  const codeOf = () => /code is (\d{6})/.exec(mail.at(-1) ?? "")![1]!;

  beforeAll(async () => {
    await prisma.loginCode.deleteMany({ where: { email: { endsWith: "@acct.test" } } });
    await prisma.kobaAccount.deleteMany({ where: { OR: [{ email: { endsWith: "@acct.test" } }, { id: { in: [DISCORD, OLD] } }, { discordId: { in: [DISCORD, OLD] } }] } });
    await prisma.xboxAccount.deleteMany({ where: { xuid: { startsWith: "acct-" } } });
    await prisma.gameIdentity.deleteMany({ where: { nameKey: { in: ["acct gamer", "accttester"] } } });
    await prisma.kobaCoinWallet.deleteMany({ where: { userId: OLD } });
    await prisma.kobaCoinWallet.create({ data: { userId: OLD, balance: 5 } });
  });

  it("signs in with an email code and makes a non-Discord account", async () => {
    await a.sendLoginCode("Player@Acct.test", new Date(), send as never);
    await expect(a.checkLoginCode("player@acct.test", "000000")).rejects.toMatchObject({ code: "code" });
    const email = await a.checkLoginCode("player@acct.test", codeOf());
    const { account, isNew } = await a.signInWithEmail(email);
    expect(isNew).toBe(true);
    expect(account.id.startsWith("k")).toBe(true);
    expect(account.discordId).toBeNull();
    await expect(a.checkLoginCode("player@acct.test", codeOf())).rejects.toMatchObject({ code: "code" });
    expect((await a.signInWithEmail(email)).account.id).toBe(account.id);
  });

  it("links Discord later, and the bot maps that Discord user to the account", async () => {
    const acct = (await a.signInWithEmail("player@acct.test")).account;
    await a.linkDiscord(acct.id, { id: DISCORD, name: "D", avatar: null });
    expect(await a.accountIdOfDiscord(DISCORD)).toBe(acct.id);
    expect(await a.discordIdOfAccount(acct.id)).toBe(DISCORD);
    expect((await a.signInWithDiscord({ id: DISCORD, name: "D", avatar: null })).id).toBe(acct.id);
    // A verified identity on the account is found from the Discord side.
    await id.saveIdentity(acct.id, "psn", "AcctTester", "ingame");
    const { checkGamertagClaim } = await import("../src/xbox");
    await expect(checkGamertagClaim("nope", DISCORD, "Someone")).rejects.toMatchObject({ code: "xbox_gamertag" });
    await prisma.gameIdentity.deleteMany({ where: { userId: acct.id } });
  });

  it("won't add a Discord that has its own KOBA data", async () => {
    const other = (await a.signInWithEmail("other@acct.test")).account;
    await expect(a.linkDiscord(other.id, { id: OLD, name: "O", avatar: null })).rejects.toMatchObject({ code: "discord_taken" });
    await expect(a.linkDiscord(other.id, { id: DISCORD, name: "D", avatar: null })).rejects.toMatchObject({ code: "discord_taken" });
  });

  it("signs in with Xbox on its own and finds the same account next time", async () => {
    const { saveXboxLink } = await import("../src/xbox");
    const first = await a.signInWithXbox({ xuid: "acct-1", gamertag: "Acct Gamer" });
    expect(first.isNew).toBe(true);
    await saveXboxLink(first.account.id, { xuid: "acct-1", gamertag: "Acct Gamer" });
    const again = await a.signInWithXbox({ xuid: "acct-1", gamertag: "Acct Gamer" });
    expect(again).toMatchObject({ isNew: false, account: { id: first.account.id } });
    expect(await id.identitiesOf(first.account.id)).toMatchObject([{ platform: "xbox", name: "Acct Gamer", method: "microsoft" }]);
    await expect(a.unlinkDiscord(first.account.id)).resolves.toBeUndefined();
    await expect(a.removeEmail(first.account.id)).resolves.toBeUndefined();
  });

  it("keeps the last way to sign in", async () => {
    const solo = (await a.signInWithEmail("solo@acct.test")).account;
    await expect(a.removeEmail(solo.id)).rejects.toMatchObject({ code: "last_method" });
  });
});

run("account type", async () => {
  const a = await import("../src/accounts");
  it("starts empty, takes Player or Business, and picks the dashboard", async () => {
    const { account } = await a.signInWithEmail("type@acct.test");
    expect(account.accountType).toBeNull();
    await expect(a.setAccountType(account.id, "admin")).rejects.toMatchObject({ code: "account_type" });
    await a.setAccountType(account.id, "business");
    expect((await a.accountOf(account.id))?.accountType).toBe("business");
    expect(a.dashboardFor("business")).toBe("/dashboard");
    expect(a.dashboardFor("player")).toBe("/me");
  });
});
