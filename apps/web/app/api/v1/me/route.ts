import { prisma, rankCard } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** "Login with KOBA": who signed in. With the rank scope, also their linked gamertag and KOBA Score. */
export const GET = v1("/v1/me", "oauth", async ({ caller }) => {
  const u = caller.user!;
  const out: Record<string, unknown> = { id: u.id, username: u.username, avatar: u.avatar };
  if (caller.scopes.includes("rank")) {
    const link = await prisma.playerLink.findFirst({ where: { discordId: u.id }, orderBy: { linkedAt: "asc" } });
    const p = link ? await prisma.rankedPlayer.findUnique({ where: { key: link.gamertag.toLowerCase() } }) : null;
    out.gamertag = link?.gamertag ?? null;
    out.rank = link ? { ...rankCard(p), tier: rankCard(p).tier.label } : null;
  }
  return json(out);
});
