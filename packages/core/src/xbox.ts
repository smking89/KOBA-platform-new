/**
 * Xbox account linking (koba, 2026-12-09). A player signs in with Microsoft once; KOBA asks Xbox Live who they are
 * and saves their XUID and gamertag on their KOBA account. That gamertag is proven, so it beats a typed one:
 * nobody else can link it on a server, and apps (Login with KOBA) get it marked as verified.
 *
 * Flow: Microsoft OAuth (scope XboxLive.signin) -> Xbox user token -> XSTS token, whose claims carry the gamertag
 * (gtg) and XUID (xid). KOBA keeps no Microsoft or Xbox tokens after reading them.
 */
import { prisma } from "./db";
import { UserError } from "./errors";
import { accountIdOfDiscord, discordIdOfAccount } from "./accounts";
import { saveIdentity } from "./identity";

const MS = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const SCOPE = "XboxLive.signin";

export function xboxConfigured(env: Record<string, string | undefined> = process.env) {
  return !!(env.XBOX_CLIENT_ID && env.XBOX_CLIENT_SECRET);
}

/** The redirect URI to register in Azure: <WEB_URL>/api/xbox/callback. */
export function xboxRedirectUri(webUrl = process.env.WEB_URL ?? "") {
  return `${webUrl.replace(/\/+$/, "")}/api/xbox/callback`;
}

export function xboxAuthorizeUrl(state: string, env: Record<string, string | undefined> = process.env) {
  const params = new URLSearchParams({
    client_id: env.XBOX_CLIENT_ID ?? "",
    response_type: "code",
    redirect_uri: xboxRedirectUri(env.WEB_URL),
    scope: SCOPE,
    state,
    prompt: "select_account",
  });
  return `${MS}/authorize?${params}`;
}

export interface XboxProfile {
  xuid: string;
  gamertag: string;
}

type Fetch = typeof fetch;

/** What to tell the player for each way linking can fail. Codes travel in the URL; only these texts are ever shown. */
export const XBOX_ERRORS: Record<string, string> = {
  off: "Xbox linking isn't switched on yet. Try again later.",
  cancelled: "Xbox wasn't linked: the Microsoft sign-in was cancelled.",
  expired: "That sign-in took too long or was opened twice. Press Link Xbox again.",
  failed: "Something went wrong talking to Xbox. Please try again in a minute.",
  xbox_signin: "Microsoft or Xbox Live didn't accept the sign-in. Please try again.",
  xbox_account: "Xbox Live wouldn't share that account. Please try again.",
  xbox_taken: "That Xbox account is already linked to another KOBA account.",
  xbox_2148916233: "That Microsoft account has no Xbox profile yet. Sign in to Xbox once to make one, then try again.",
  xbox_2148916235: "Xbox Live isn't available in that account's country.",
  xbox_2148916236: "That account needs adult verification on xbox.com first.",
  xbox_2148916237: "That account needs adult verification on xbox.com first.",
  xbox_2148916238: "That's a child account. An adult has to add it to a Microsoft family before it can link.",
};

export function xboxErrorText(code: string | undefined | null) {
  return code ? (XBOX_ERRORS[code] ?? XBOX_ERRORS.failed!) : null;
}

const fail = (code: string) => new UserError(code, XBOX_ERRORS[code]!);

/** Swaps the sign-in code for the player's Xbox identity. Throws UserError with a reason the player can act on. */
export async function xboxProfileFromCode(code: string, env: Record<string, string | undefined> = process.env, f: Fetch = fetch): Promise<XboxProfile> {
  const tokenRes = await f(`${MS}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.XBOX_CLIENT_ID ?? "",
      client_secret: env.XBOX_CLIENT_SECRET ?? "",
      grant_type: "authorization_code",
      code,
      redirect_uri: xboxRedirectUri(env.WEB_URL),
      scope: SCOPE,
    }),
  });
  if (!tokenRes.ok) throw fail("xbox_signin");
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) throw fail("xbox_signin");

  const json = { "Content-Type": "application/json", Accept: "application/json" };
  const userRes = await f("https://user.auth.xboxlive.com/user/authenticate", {
    method: "POST",
    headers: { ...json, "x-xbl-contract-version": "1" },
    body: JSON.stringify({
      Properties: { AuthMethod: "RPS", SiteName: "user.auth.xboxlive.com", RpsTicket: `d=${access_token}` },
      RelyingParty: "http://auth.xboxlive.com",
      TokenType: "JWT",
    }),
  });
  if (!userRes.ok) throw fail("xbox_signin");
  const user = (await userRes.json()) as { Token?: string };
  if (!user.Token) throw fail("xbox_signin");

  const xstsRes = await f("https://xsts.auth.xboxlive.com/xsts/authorize", {
    method: "POST",
    headers: { ...json, "x-xbl-contract-version": "1" },
    body: JSON.stringify({ Properties: { SandboxId: "RETAIL", UserTokens: [user.Token] }, RelyingParty: "http://xboxlive.com", TokenType: "JWT" }),
  });
  if (!xstsRes.ok) {
    const err = (await xstsRes.json().catch(() => ({}))) as { XErr?: number | string };
    const known = `xbox_${String(err.XErr ?? "")}`;
    throw fail(XBOX_ERRORS[known] ? known : "xbox_account");
  }
  const xsts = (await xstsRes.json()) as { DisplayClaims?: { xui?: { gtg?: string; xid?: string }[] } };
  const claim = xsts.DisplayClaims?.xui?.[0];
  if (!claim?.xid || !claim.gtg) throw fail("xbox_account");
  return { xuid: claim.xid, gamertag: claim.gtg };
}

/**
 * Saves the player's Xbox account. One Xbox account per KOBA account. Anyone else who typed this gamertag on a
 * server loses that server link, because the gamertag is now proven to be this player's.
 */
export async function saveXboxLink(userId: string, profile: XboxProfile, now = new Date()) {
  const taken = await prisma.xboxAccount.findUnique({ where: { xuid: profile.xuid } });
  if (taken && taken.userId !== userId) throw fail("xbox_taken");
  const gamertag = profile.gamertag.slice(0, 32);
  const discordId = await discordIdOfAccount(userId);
  await prisma.$transaction([
    prisma.xboxAccount.upsert({
      where: { userId },
      create: { userId, xuid: profile.xuid, gamertag, linkedAt: now, checkedAt: now },
      update: { xuid: profile.xuid, gamertag, checkedAt: now },
    }),
    prisma.playerLink.deleteMany({ where: { gamertag: { equals: gamertag, mode: "insensitive" }, ...(discordId ? { NOT: { discordId } } : {}) } }),
  ]);
  // The central identity every KOBA platform reads (identity.ts). Microsoft sign-in beats an in-game claim.
  await saveIdentity(userId, "xbox", gamertag, "microsoft", now);
  return { gamertag };
}

export async function unlinkXbox(userId: string) {
  await prisma.$transaction([prisma.xboxAccount.deleteMany({ where: { userId } }), prisma.gameIdentity.deleteMany({ where: { userId, platform: "xbox" } })]);
}

export async function xboxAccountOf(userId: string) {
  return prisma.xboxAccount.findUnique({ where: { userId }, select: { gamertag: true, linkedAt: true, checkedAt: true } });
}

/** The KOBA account that proved it owns this gamertag through Xbox, if any (newest check wins after a rename). */
export async function xboxOwnerOf(gamertag: string): Promise<string | null> {
  const row = await prisma.xboxAccount.findFirst({ where: { gamertag: { equals: gamertag.trim(), mode: "insensitive" } }, orderBy: { checkedAt: "desc" }, select: { userId: true } });
  return row?.userId ?? null;
}

/**
 * Checks a gamertag a player is linking on a server. With a verified identity (Xbox sign-in or the in-game challenge,
 * either platform), only those names are allowed, and they win over anyone who typed them. Without one, a name someone
 * else verified is refused. Returns the name to save, spelled the way it was verified.
 */
export async function checkGamertagClaim(guildId: string, discordId: string, typed: string): Promise<{ gamertag: string; verified: boolean }> {
  const want = typed.trim().toLowerCase();
  const accountId = await accountIdOfDiscord(discordId);
  const mine = await prisma.gameIdentity.findMany({ where: { userId: accountId }, orderBy: { verifiedAt: "desc" }, select: { name: true, nameKey: true } });
  if (mine.length) {
    const hit = mine.find((m) => m.nameKey === want);
    if (!hit) {
      const names = mine.map((m) => `**${m.name}**`).join(" or ");
      throw new UserError("xbox_gamertag", `Your KOBA account is verified as ${names}, so that's your name here. Type it, or change it on your KOBA account page first.`);
    }
    await prisma.playerLink.deleteMany({ where: { guildId, gamertag: { equals: hit.name, mode: "insensitive" }, NOT: { discordId } } });
    return { gamertag: hit.name, verified: true };
  }
  const owner = (await prisma.gameIdentity.findFirst({ where: { nameKey: want }, select: { userId: true } }))?.userId ?? (await xboxOwnerOf(typed));
  if (owner && owner !== accountId) throw new UserError("taken", "That gamertag is verified on another KOBA account. Ask staff if it's yours.");
  return { gamertag: typed.trim(), verified: false };
}
