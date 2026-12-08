import { prisma, rankCard } from "@kobabot/core";
import { SANDBOX, intParam, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** Global KOBA Score leaderboard. Players held for review are left out. */
export const GET = v1("/v1/rankings", "rankings:read", async ({ req, caller }) => {
  const limit = intParam(req.nextUrl.searchParams, "limit", 25, 1, 100);
  if (caller.sandbox) return json({ sandbox: true, players: SANDBOX.rankings.slice(0, limit) });
  const rows = await prisma.rankedPlayer.findMany({ where: { flagged: false, fights: { gt: 0 } }, orderBy: { score: "desc" }, take: limit });
  return json(
    { players: rows.map((p, i) => { const c = rankCard(p); return { rank: i + 1, gamertag: p.gamertag, score: c.score, tier: c.tier.label, fights: p.fights, level: c.level }; }) },
    { cache: "public, max-age=60" },
  );
});
