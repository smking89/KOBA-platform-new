import { accountOf, identitiesOf, prisma, rankCard } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/**
 * "Login with KOBA": who signed in. With the rank scope, also their gamertag and KOBA Score. The gamertag comes from the
 * central KOBA identity when the player verified one (Xbox sign-in or the in-game check, Xbox or PlayStation), so every
 * KOBA app sees the same player: gamertag_verified is true then. With the rank or identity scope, identities lists both.
 */
export const GET = v1("/v1/me", "oauth", async ({ caller }) => {
  const u = caller.user!;
  // account_type: "player" or "business", picked on first sign-in, so apps open the right dashboard.
  const out: Record<string, unknown> = { id: u.id, username: u.username, avatar: u.avatar, account_type: (await accountOf(u.id))?.accountType ?? null };
  const wantRank = caller.scopes.includes("rank");
  if (wantRank || caller.scopes.includes("identity")) {
    const ids = await identitiesOf(u.id);
    out.identities = ids.map((i) => ({ platform: i.platform, name: i.name, verified: true, method: i.method }));
    if (wantRank) {
      const link = ids.length ? null : await prisma.playerLink.findFirst({ where: { discordId: u.id }, orderBy: { linkedAt: "asc" } });
      const gamertag = ids[0]?.name ?? link?.gamertag ?? null;
      const p = gamertag ? await prisma.rankedPlayer.findUnique({ where: { key: gamertag.toLowerCase() } }) : null;
      out.gamertag = gamertag;
      out.gamertag_verified = ids.length > 0;
      out.platform = ids[0]?.platform ?? null;
      out.rank = gamertag ? { ...rankCard(p), tier: rankCard(p).tier.label } : null;
    }
  }
  return json(out);
});
