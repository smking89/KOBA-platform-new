import { ApiError, devAudit, hasGrant, prisma } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** Game chat can't show emojis. */
const stripEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "");

/** Adds a repeating in-game announcement. Only for apps the server owner approved for servers:write. */
export const POST = v1<{ guildId: string }>("/v1/servers/{guildId}/announcements", "servers:write", async ({ req, params, caller }) => {
  let body: { message?: unknown; everyMinutes?: unknown };
  try {
    body = await req.json();
  } catch {
    throw new ApiError(400, "bad_body", "Send a JSON body.");
  }
  const message = stripEmoji(String(body.message ?? "")).replace(/\s+/g, " ").trim();
  if (message.length < 2 || message.length > 200) throw new ApiError(400, "bad_param", "message must be 2 to 200 characters (emojis are removed: game chat can't show them).");
  const everyMinutes = body.everyMinutes == null ? 60 : Number(body.everyMinutes);
  if (!Number.isInteger(everyMinutes) || everyMinutes < 10 || everyMinutes > 1440) throw new ApiError(400, "bad_param", "everyMinutes must be a whole number from 10 to 1440.");
  if (caller.sandbox) return json({ sandbox: true, announcement: { id: "ann_sandbox", message, everyMinutes, enabled: true } }, { status: 201 });
  if (!(await hasGrant(caller.appId, params.guildId, "servers:write"))) throw new ApiError(403, "not_approved", "The server owner hasn't approved this app to change their server. Ask them from the developer portal.");
  const count = await prisma.announcement.count({ where: { guildId: params.guildId } });
  if (count >= 25) throw new ApiError(409, "limit", "This server already has 25 announcements.");
  const a = await prisma.announcement.create({ data: { guildId: params.guildId, message, everyMinutes } });
  await devAudit(`app:${caller.appId}`, "api.announcement_create", caller.appId, { guildId: params.guildId, announcementId: a.id });
  await prisma.auditLog.create({ data: { guildId: params.guildId, actorId: `app:${caller.appId}`, action: "developer.announcement_create", target: a.id } });
  return json({ announcement: { id: a.id, message: a.message, everyMinutes: a.everyMinutes, enabled: a.enabled } }, { status: 201 });
});
