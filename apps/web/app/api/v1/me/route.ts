import { prisma, rankCard } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** "Login with KOBA": who signed in. With the rank scope, also their gamertag (gamertag_verified when proven through Xbox) and KOBA Score. */
export const GET = v1("/v1/me", "oauth", async ({ caller }) => {
  const u = caller.user!;
  const out: Record<string, unknown> = { id: u.id, username: u.username, avatar: u.avatar };
  if (caller.scopes.includes("rank")) {
    // A gamertag proven through Xbox wins over one typed on a server.
    const [xbox, link] = await Promise.all([
      prisma.xboxAccount.findUnique({ where: { userId: u.id }, select: { gamertag: true } }),
      prisma.playerLink.findFirst({ where: { discordId: u.id }, orderBy: { linkedAt: "asc" } }),
    ]);
    const gamertag = xbox?.gamertag ?? link?.gamertag ?? null;
    const p = gamertag ? await prisma.rankedPlayer.findUnique({ where: { key: gamertag.toLowerCase() } }) : null;
    out.gamertag = gamertag;
    out.gamertag_verified = !!xbox;
    out.rank = gamertag ? { ...rankCard(p), tier: rankCard(p).tier.label } : null;
  }
  return json(out);
});
