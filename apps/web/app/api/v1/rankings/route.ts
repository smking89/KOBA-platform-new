import { cleanBoardType, prisma, publicRankings, rankCard } from "@kobabot/core";
import { SANDBOX, intParam, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

const SANDBOX_BOARDS = {
  clans: [{ place: 1, name: "Sandbox Raiders", sub: "[SBX] · EU · 8 members", score: 9120, href: null }],
  servers: [{ place: 1, name: "KOBA Sandbox Server", sub: "2 game servers", score: 87, href: null }],
};

/**
 * KOBA leaderboards. type=players (default, the global KOBA Score board; players held for review are left out),
 * type=clans (members' scores added up; region=na|eu|oce|asia-sa) or type=servers (KOBA's server rating).
 */
export const GET = v1("/v1/rankings", "rankings:read", async ({ req, caller }) => {
  const q = req.nextUrl.searchParams;
  const limit = intParam(q, "limit", 25, 1, 100);
  const type = cleanBoardType(q.get("type"));
  if (type !== "players") {
    if (caller.sandbox) return json({ sandbox: true, type, rows: SANDBOX_BOARDS[type].slice(0, limit) });
    return json({ type, rows: await publicRankings(type, limit, q.get("region") ?? undefined) }, { cache: "public, max-age=60" });
  }
  if (caller.sandbox) return json({ sandbox: true, players: SANDBOX.rankings.slice(0, limit) });
  const rows = await prisma.rankedPlayer.findMany({ where: { flagged: false, fights: { gt: 0 } }, orderBy: { score: "desc" }, take: limit });
  return json(
    { players: rows.map((p, i) => { const c = rankCard(p); return { rank: i + 1, gamertag: p.gamertag, score: c.score, tier: c.tier.label, fights: p.fights, level: c.level }; }) },
    { cache: "public, max-age=60" },
  );
});
