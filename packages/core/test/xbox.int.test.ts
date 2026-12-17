/** Xbox linking and gamertag claims. Skipped when TEST_DATABASE_URL is not set. */
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const run = url ? describe : describe.skip;

run("Xbox linking", async () => {
  const { prisma } = await import("../src/db");
  const x = await import("../src/xbox");
  const G = "xb-guild";

  beforeAll(async () => {
    await prisma.xboxAccount.deleteMany({ where: { userId: { startsWith: "xb-" } } });
    await prisma.gameIdentity.deleteMany({ where: { userId: { startsWith: "xb-" } } });
    await prisma.guild.deleteMany({ where: { id: G } });
    await prisma.guild.create({ data: { id: G, name: "Xbox test" } });
    // Someone typed the real owner's gamertag on a server before the owner linked Xbox.
    await prisma.playerLink.create({ data: { guildId: G, discordId: "xb-faker", gamertag: "kova us" } });
  });

  it("links Xbox and removes anyone else who typed that gamertag", async () => {
    await x.saveXboxLink("xb-owner", { xuid: "xb-1", gamertag: "Kova US" });
    expect(await x.xboxAccountOf("xb-owner")).toMatchObject({ gamertag: "Kova US" });
    expect(await prisma.playerLink.count({ where: { guildId: G, discordId: "xb-faker" } })).toBe(0);
    expect(await x.xboxOwnerOf("KOVA us")).toBe("xb-owner");
  });

  it("refuses the same Xbox account on a second KOBA account", async () => {
    await expect(x.saveXboxLink("xb-other", { xuid: "xb-1", gamertag: "Kova US" })).rejects.toMatchObject({ code: "xbox_taken" });
  });

  it("keeps a renamed gamertag up to date", async () => {
    await x.saveXboxLink("xb-owner", { xuid: "xb-1", gamertag: "Kova Renamed" });
    expect(await x.xboxAccountOf("xb-owner")).toMatchObject({ gamertag: "Kova Renamed" });
    await x.saveXboxLink("xb-owner", { xuid: "xb-1", gamertag: "Kova US" });
  });

  it("checks gamertags typed on a server", async () => {
    await expect(x.checkGamertagClaim(G, "xb-faker", "Kova US")).rejects.toMatchObject({ code: "taken" });
    await expect(x.checkGamertagClaim(G, "xb-owner", "Someone Else")).rejects.toMatchObject({ code: "xbox_gamertag" });
    expect(await x.checkGamertagClaim(G, "xb-owner", "kova us")).toEqual({ gamertag: "Kova US", verified: true });
    expect(await x.checkGamertagClaim(G, "xb-nobody", "Free Tag")).toEqual({ gamertag: "Free Tag", verified: false });
  });

  it("unlinks", async () => {
    await x.unlinkXbox("xb-owner");
    expect(await x.xboxAccountOf("xb-owner")).toBeNull();
    expect(await x.xboxOwnerOf("Kova US")).toBeNull();
  });
});
