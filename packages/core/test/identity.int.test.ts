/** Central identity and the in-game challenge. Skipped when TEST_DATABASE_URL is not set. */
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("central identity", async () => {
  const { prisma } = await import("../src/db");
  const id = await import("../src/identity");
  const G = "id-guild";
  let S = "";

  beforeAll(async () => {
    await prisma.gameIdentity.deleteMany({ where: { userId: { startsWith: "id-" } } });
    await prisma.identityChallenge.deleteMany({ where: { userId: { startsWith: "id-" } } });
    await prisma.guild.deleteMany({ where: { id: { in: [G, `${G}2`] } } });
    await prisma.guild.create({ data: { id: G, name: "Identity test" } });
    await prisma.guild.create({ data: { id: `${G}2`, name: "Identity test 2" } });
    S = (await prisma.gameServer.create({ data: { guildId: G, name: "Main", host: "1.2.3.4", rconPort: 1, rconPasswordEnc: "x", lastSyncAt: new Date() } })).id;
    await prisma.playerLink.create({ data: { guildId: G, discordId: "id-faker", gamertag: "PsnHero" } });
  });

  const chat = (emote: string, player = "PsnHero") => ({ channel: "LOCAL" as const, player, emote });

  it("verifies a PlayStation name with the random sequence", async () => {
    const c = await id.startIdentityChallenge("id-owner", { platform: "psn", name: "PsnHero", serverId: S });
    const steps = c.steps.map((s) => s.id);
    expect(await id.identityOnChat(S, chat(steps[0]!, "SomeoneElse"))).toEqual({ kind: "none" });
    expect(await id.identityOnChat(S, chat(steps[0]!))).toMatchObject({ kind: "progress", done: 1 });
    expect(await id.identityOnChat(S, chat(steps[2]!))).toMatchObject({ kind: "progress", done: 0 });
    await id.identityOnChat(S, chat(steps[0]!));
    await id.identityOnChat(S, chat(steps[1]!));
    expect(await id.identityOnChat(S, chat(steps[2]!), "psn")).toMatchObject({ kind: "verified", name: "PsnHero", platform: "psn" });
    expect(await id.identitiesOf("id-owner")).toMatchObject([{ platform: "psn", name: "PsnHero", method: "ingame" }]);
    expect(await prisma.playerLink.count({ where: { discordId: "id-faker" } })).toBe(0);
    expect((await id.currentIdentityChallenge("id-owner"))?.status).toBe("verified");
  });

  it("links the verified name in a Discord server without /link", async () => {
    expect(await id.autoLinkGuild(`${G}2`, "id-owner")).toBe("PsnHero");
    expect(await id.autoLinkGuild(`${G}2`, "id-owner")).toBeNull();
  });

  it("refuses a name another account verified", async () => {
    await expect(id.startIdentityChallenge("id-other", { platform: "psn", name: "psnhero", serverId: S })).rejects.toMatchObject({ code: "identity_taken" });
  });

  it("fails when the console shows the other platform", async () => {
    const c = await id.startIdentityChallenge("id-x", { platform: "xbox", name: "XGuy", serverId: S });
    const steps = c.steps.map((s) => s.id);
    for (const s of steps.slice(0, 2)) await id.identityOnChat(S, chat(s, "XGuy"));
    expect(await id.identityOnChat(S, chat(steps[2]!, "XGuy"), "psn")).toMatchObject({ kind: "failed" });
    expect(await id.identitiesOf("id-x")).toEqual([]);
  });
});
