import { ApiError, prisma, rankCard } from "@kobabot/core";
import { SANDBOX, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

export const GET = v1<{ gamertag: string }>("/v1/rankings/{gamertag}", "rankings:read", async ({ params, caller }) => {
  const tag = decodeURIComponent(params.gamertag).trim();
  if (caller.sandbox) {
    const p = SANDBOX.rankings.find((r) => r.gamertag.toLowerCase() === tag.toLowerCase()) ?? SANDBOX.rankings[0]!;
    return json({ sandbox: true, ...p });
  }
  const p = await prisma.rankedPlayer.findUnique({ where: { key: tag.toLowerCase() } });
  if (!p || p.flagged) throw new ApiError(404, "not_found", "No ranked player with that gamertag.");
  const c = rankCard(p);
  return json({ gamertag: p.gamertag, score: c.score, peakScore: p.peakScore, tier: c.tier.label, level: c.level, xp: c.xp, prestige: c.prestige, fights: p.fights, streak: p.streak }, { cache: "public, max-age=60" });
});
