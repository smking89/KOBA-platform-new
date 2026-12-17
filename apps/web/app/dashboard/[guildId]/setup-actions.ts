"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  UserError,
  canUseTemplate,
  checkTemplate,
  clampCalibration,
  decryptSecret,
  lengthCheck,
  announcementCommands,
  guildQrStyle,
  qrSayCommand,
  WebRcon,
  saveServerMap,
  captureLayout,
  checkUpload,
  enqueueJob,
  getPrebuiltTemplate,
  isGameId,
  layoutSchema,
  parseBackup,
  resetGameAsset,
  saveGameAsset,
  prisma,
  unknownRoles,
  messageEvent,
  hasEmoji,
  resetMessage,
  saveMessage,
  FEATURES,
  saveFeatureSettings,
  saveOnboarding,
  CARD_PRESETS,
  type SwitchId,
} from "@kobabot/core";
import { getCategories, getGuildRoles, getGuildStructure, getTextChannels, getVoiceChannels } from "@/lib/discord";
import { requireGuild } from "@/lib/session";


function back(path: string, params: Record<string, string>, hash?: string): never {
  redirect(`${path}?${new URLSearchParams(params)}${hash ? `#${hash}` : ""}`);
}

/** Every uploaded file goes through the shared checks (type, virus scan, limits, audit log). */
async function readJsonFile(fd: FormData, key: string, ctx: { guildId: string; userId: string; purpose: string }): Promise<unknown> {
  const file = fd.get(key);
  if (!(file instanceof File) || file.size === 0) throw new UserError("no_file", "Choose a file first.");
  // Refuse obviously huge files before reading them into memory.
  const max = ctx.purpose === "backup" ? 16 : 2;
  if (file.size > max * 1024 * 1024) throw new UserError("too_big", `That file is too big (${max} MB max).`);
  const checked = await checkUpload({ ...ctx, source: "web", filename: file.name }, new Uint8Array(await file.arrayBuffer()), "json");
  if (checked.kind !== "json") throw new UserError("bad_json", "That file isn't a KOBAbot file.");
  return checked.value;
}

function errorText(e: unknown): string {
  if (e instanceof UserError) return e.message;
  if (e && typeof e === "object" && "issues" in e) {
    const issue = (e as { issues: { path: PropertyKey[]; message: string }[] }).issues[0];
    return issue ? `File problem at ${issue.path.join(".") || "top"}: ${issue.message}` : "That file isn't valid.";
  }
  throw e;
}

// ---------- settings ----------

export async function saveSettings(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const [roles, channels] = await Promise.all([getGuildRoles(guildId), getTextChannels(guildId)]);
  const roleIds = new Set(roles.map((r) => r.id));
  const staffRoleIds = fd.getAll("staffRoleIds").map(String).filter((id) => roleIds.has(id)).slice(0, 25);
  const linkRoleId = String(fd.get("linkRoleId") ?? "");
  const logChannelId = String(fd.get("logChannelId") ?? "");
  await prisma.guild.update({
    where: { id: guildId },
    data: {
      staffRoleIds,
      linkRoleId: roleIds.has(linkRoleId) ? linkRoleId : null,
      logChannelId: channels.some((c) => c.id === logChannelId) ? logChannelId : null,
    },
  });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "settings.update", details: { staffRoleIds, linkRoleId, logChannelId } } });
  revalidatePath(`/dashboard/${guildId}/settings`);
  back(`/dashboard/${guildId}/settings`, { saved: "1" });
}

// ---------- feature switches ----------

export async function saveFeatures(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const roles = await getGuildRoles(guildId);
  const roleIds = new Set(roles.map((r) => r.id));
  const off: SwitchId[] = FEATURES.filter((f) => fd.get(`on_${f.id}`) !== "1").map((f) => f.id);
  const featureRoles: Partial<Record<SwitchId, string[]>> = {};
  for (const f of FEATURES) {
    const ids = fd.getAll(`roles_${f.id}`).map(String).filter((id) => roleIds.has(id) && id !== guildId);
    if (ids.length) featureRoles[f.id] = ids.slice(0, 25);
  }
  await saveFeatureSettings(guildId, { off, roles: featureRoles });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "features.update", details: { off, roles: featureRoles } } });
  revalidatePath(`/dashboard/${guildId}/features`);
  back(`/dashboard/${guildId}/features`, { saved: "1" });
}

// ---------- onboarding ----------

export async function saveOnboardingForm(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const [roles, text, voice, cats] = await Promise.all([getGuildRoles(guildId), getTextChannels(guildId), getVoiceChannels(guildId), getCategories(guildId)]);
  const role = (k: string) => {
    const v = String(fd.get(k) ?? "");
    return roles.some((r) => r.id === v && r.id !== guildId && !r.managed) ? v : null;
  };
  const inList = (list: { id: string }[], k: string) => {
    const v = String(fd.get(k) ?? "");
    return list.some((c) => c.id === v) ? v : null;
  };
  const str = (k: string) => String(fd.get(k) ?? "").trim();
  const num = (k: string) => Number(fd.get(k) ?? 0) || 0;
  const on = (k: string) => fd.get(k) === "on";
  const timeRoles = [0, 1, 2, 3, 4]
    .map((n) => ({ roleId: role(`tr_role_${n}`), minutes: Math.round(num(`tr_days_${n}`) * 1440) }))
    .filter((t): t is { roleId: string; minutes: number } => !!t.roleId && t.minutes > 0);
  const preset = str("cardPreset");
  await saveOnboarding(guildId, {
    welcomeOn: on("welcomeOn"),
    welcomeChannelId: inList(text, "welcomeChannelId"),
    welcomeMessage: str("welcomeMessage") || "Welcome {user} to **{server}**!",
    welcomeCard: on("welcomeCard"),
    cardPreset: CARD_PRESETS[preset] ? preset : "ember",
    cardGreeting: str("cardGreeting") || "Welcome to {server}",
    cardShowInviter: on("cardShowInviter"),
    welcomeDm: on("welcomeDm"),
    dmMessage: str("dmMessage") || "Welcome to {server}!",
    leaveOn: on("leaveOn"),
    leaveChannelId: inList(text, "leaveChannelId"),
    leaveMessage: str("leaveMessage") || "**{username}** left {server}.",
    autoRoleIds: fd.getAll("autoRoleIds").map(String).filter((id) => roles.some((r) => r.id === id && r.id !== guildId && !r.managed)).slice(0, 10),
    autoRoleDelaySec: num("autoRoleDelaySec"),
    verifyOn: on("verifyOn"),
    verifiedRoleId: role("verifiedRoleId"),
    verifyTimeoutMin: num("verifyTimeoutMin"),
    verifyKick: on("verifyKick"),
    platformOn: on("platformOn"),
    xboxRoleId: role("xboxRoleId"),
    playstationRoleId: role("playstationRoleId"),
    steamRoleId: role("steamRoleId"),
    timeRoles,
    tempHubId: inList(voice, "tempHubId"),
    tempCategoryId: inList(cats, "tempCategoryId"),
    tempName: str("tempName") || "{username}'s room",
    tempLimit: num("tempLimit"),
  });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "onboarding.update" } });
  revalidatePath(`/dashboard/${guildId}/onboarding`);
  back(`/dashboard/${guildId}/onboarding`, { saved: "1" });
}

// ---------- templates ----------

export async function applyTemplate(guildId: string, ref: { templateId?: string; customTemplateId?: string }) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/templates`;
  try {
    if (ref.templateId) {
      const t = getPrebuiltTemplate(ref.templateId);
      if (!t || !canUseTemplate(t, guildId)) throw new UserError("locked", "That template isn't available for this server.");
    } else if (!(await prisma.guildTemplate.findFirst({ where: { id: ref.customTemplateId, guildId } }))) {
      throw new UserError("missing", "That template no longer exists.");
    }
    await enqueueJob(guildId, "APPLY_TEMPLATE", { ...ref, postPanels: true }, session.userId);
  } catch (e) {
    back(path, { error: errorText(e) });
  }
  revalidatePath(path);
  back(path, { started: "1" });
}

export async function saveCurrentAsTemplate(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/templates`;
  const name = String(fd.get("name") ?? "").trim().slice(0, 60) || "My server";
  try {
    const live = await getGuildStructure(guildId);
    if (!live) throw new UserError("discord", "Couldn't read your Discord server. Check KOBAbot is still in it.");
    const layout = captureLayout(guildId, live.roles, live.channels);
    await prisma.guildTemplate.upsert({
      where: { guildId_name: { guildId, name } },
      create: { guildId, name, description: String(fd.get("description") ?? "").slice(0, 200), layout, createdBy: session.userId },
      update: { layout, description: String(fd.get("description") ?? "").slice(0, 200) },
    });
  } catch (e) {
    back(path, { error: errorText(e) });
  }
  revalidatePath(path);
  back(path, { saved: name });
}

/** Accepts a template file downloaded from KOBAbot, or a bare layout. */
export async function uploadTemplate(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/templates`;
  let name = "";
  try {
    const json = (await readJsonFile(fd, "file", { guildId, userId: session.userId, purpose: "template" })) as Record<string, unknown>;
    const layout = layoutSchema.parse(json.kind === "kobabot-template" ? json.layout : json);
    const missing = unknownRoles(layout);
    if (missing.length) throw new UserError("roles", `The file gives permissions to roles it doesn't create: ${missing.slice(0, 5).join(", ")}.`);
    name = (String(fd.get("name") ?? "").trim() || (typeof json.name === "string" ? json.name : "") || "Uploaded template").slice(0, 60);
    const description = typeof json.description === "string" ? json.description.slice(0, 200) : "";
    await prisma.guildTemplate.upsert({
      where: { guildId_name: { guildId, name } },
      create: { guildId, name, description, layout, createdBy: session.userId },
      update: { layout, description },
    });
  } catch (e) {
    back(path, { error: errorText(e) });
  }
  revalidatePath(path);
  back(path, { saved: name });
}

export async function deleteTemplate(guildId: string, templateId: string) {
  await requireGuild(guildId);
  await prisma.guildTemplate.deleteMany({ where: { id: templateId, guildId } });
  revalidatePath(`/dashboard/${guildId}/templates`);
}

// ---------- backups ----------

export async function restoreBackup(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/backup`;
  try {
    const backup = parseBackup(await readJsonFile(fd, "file", { guildId, userId: session.userId, purpose: "backup" }));
    const options = { layout: fd.get("layout") === "on", config: fd.get("config") === "on", serverName: fd.get("serverName") === "on" };
    if (!options.layout && !options.config && !options.serverName) throw new UserError("nothing", "Pick at least one thing to restore.");
    // Kit pictures stay in the file only; KOBA makes them again, so the job doesn't carry them.
    await enqueueJob(guildId, "RESTORE", { backup: { ...backup, kitImages: [] }, ...options }, session.userId);
  } catch (e) {
    back(path, { error: errorText(e) });
  }
  revalidatePath(path);
  back(path, { started: "1" });
}

// ---------- games ----------

export async function saveGameSettings(guildId: string, game: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  if (!isGameId(game)) return;
  const n = (key: string, fallback: number, min: number, max: number) => {
    const v = Number.parseInt(String(fd.get(key) ?? ""), 10);
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  };
  const [currencies, channels] = await Promise.all([prisma.currency.findMany({ where: { guildId }, select: { id: true } }), getTextChannels(guildId)]);
  const minBet = n("minBet", 10, 1, 1_000_000_000);
  const lossRaw = String(fd.get("dailyLossLimit") ?? "").trim();
  const data = {
    enabled: fd.get("enabled") === "on",
    currencyIds: fd.getAll("currencyIds").map(String).filter((id) => currencies.some((c) => c.id === id)),
    channelIds: fd.getAll("channelIds").map(String).filter((id) => channels.some((c) => c.id === id)),
    minBet,
    maxBet: Math.max(minBet, n("maxBet", 10_000, 1, 1_000_000_000)),
    houseEdgePct: n("houseEdgePct", 0, 0, 20),
    cooldownSeconds: n("cooldownSeconds", 5, 0, 3600),
    dailyLossLimit: lossRaw === "" ? null : n("dailyLossLimit", 0, 1, 1_000_000_000),
    ...(game === "itemspin" ? { options: { explosives: fd.get("explosives") === "on", tier3: fd.get("tier3") === "on" } } : {}),
  };
  await prisma.gameSetting.upsert({ where: { guildId_game: { guildId, game } }, create: { guildId, game, ...data }, update: data });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "games.update", target: game, details: data } });
  revalidatePath(`/dashboard/${guildId}/games`);
  back(`/dashboard/${guildId}/games`, { saved: game });
}

// ---------- game art ----------

/** An owner's own picture for one part of a game. Goes through the upload scanner first. */
export async function uploadGameArt(guildId: string, game: string, slot: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/games`;
  const file = fd.get("file");
  try {
    if (!(file instanceof File) || file.size === 0) throw new UserError("no_file", "Choose a picture first.");
    if (file.size > 512 * 1024) throw new UserError("too_big", "That picture is too big (512 KB max).");
    await saveGameAsset({ guildId, userId: session.userId, source: "web", filename: file.name }, game, slot, new Uint8Array(await file.arrayBuffer()));
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "games.art", target: `${game}:${slot}` } });
  } catch (e) {
    back(path, { error: errorText(e), open: game });
  }
  revalidatePath(path);
  back(path, { saved: game, open: game });
}

export async function resetGameArt(guildId: string, game: string, slot: string) {
  const { session } = await requireGuild(guildId);
  await resetGameAsset(guildId, game, slot);
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "games.art_reset", target: `${game}:${slot}` } });
  const path = `/dashboard/${guildId}/games`;
  revalidatePath(path);
  back(path, { saved: game, open: game });
}

// ---------- killfeed ----------

export async function saveKillfeed(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/killfeed`;
  const [currencies, channels] = await Promise.all([prisma.currency.findMany({ where: { guildId }, select: { id: true } }), getTextChannels(guildId)]);
  const int = (key: string, min: number, max: number) => Math.min(max, Math.max(min, Number.parseInt(String(fd.get(key) ?? "0"), 10) || 0));
  const cur = (key: string) => {
    const v = String(fd.get(key) ?? "");
    return currencies.some((c) => c.id === v) ? v : null;
  };
  const channelId = String(fd.get("channelId") ?? "");
  const pveChannelId = String(fd.get("pveChannelId") ?? "");
  const known = (id: string) => (channels.some((c) => c.id === id) ? id : null);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, select: { id: true } });
  const serverChannels = servers.map((sv) => ({ id: sv.id, channelId: known(String(fd.get(`server:${sv.id}`) ?? "")) }));
  const pvpTemplates = fd.getAll("pvpTemplates").map((t) => String(t).trim()).filter(Boolean).slice(0, 10);
  const pveTemplate = String(fd.get("pveTemplate") ?? "").trim() || null;
  for (const t of [...pvpTemplates, ...(pveTemplate ? [pveTemplate] : [])]) {
    const problem = checkTemplate(t);
    if (problem) back(path, { error: problem });
  }
  const data = {
    enabled: fd.get("enabled") === "on",
    channelId: channels.some((c) => c.id === channelId) ? channelId : null,
    showNpc: fd.get("showNpc") === "on",
    pveChannelId: known(pveChannelId),
    pvpTemplates,
    pveTemplate,
    stealPct: int("stealPct", 0, 50),
    stealCurrencyId: cur("stealCurrencyId"),
    killReward: int("killReward", 0, 1_000_000),
    rewardCurrencyId: cur("rewardCurrencyId"),
  };
  if (data.enabled && !data.channelId && !serverChannels.some((c) => c.channelId)) back(path, { error: "Pick a channel for the killfeed first." });
  const inGame = { killfeedInGame: fd.get("killfeedInGame") === "on", killfeedTemplate: String(fd.get("killfeedTemplate") ?? "").trim().slice(0, 2000) };
  if (inGame.killfeedInGame) {
    try {
      checkInGame(inGame.killfeedTemplate, "in-game killfeed line");
      const problem = checkTemplate(inGame.killfeedTemplate) ?? (hasEmoji(inGame.killfeedTemplate) ? "Rust Console chat can't show emojis. Remove them from the in-game line." : null);
      if (problem) throw new UserError("template", problem);
    } catch (e) {
      back(path, { error: errorText(e) });
    }
  }
  await prisma.inGameSetting.upsert({ where: { guildId }, create: { guildId, ...inGame }, update: inGame });
  await prisma.killfeedSetting.upsert({ where: { guildId }, create: { guildId, ...data }, update: data });
  for (const sc of serverChannels) await prisma.gameServer.update({ where: { id: sc.id }, data: { killfeedChannelId: sc.channelId } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "killfeed.update", details: { ...data, serverChannels } } });
  revalidatePath(path);
  back(path, { saved: "1" });
}

// ---------- server maps and ranked ----------

export async function uploadServerMap(guildId: string, serverId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/servers/${serverId}`;
  const file = fd.get("file");
  try {
    if (!(file instanceof File) || file.size === 0) throw new UserError("no_file", "Choose a map picture first.");
    if (file.size > 8 * 1024 * 1024) throw new UserError("too_big", "That map is too big (8 MB max).");
    await saveServerMap({ guildId, userId: session.userId, source: "web", filename: file.name }, serverId, new Uint8Array(await file.arrayBuffer()));
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "server.map", target: serverId } });
  } catch (e) {
    back(path, { error: errorText(e) });
  }
  revalidatePath(path);
  back(path, { saved: "map" });
}

export async function saveMapCalibration(guildId: string, serverId: string, fd: FormData) {
  await requireGuild(guildId);
  const c = clampCalibration(Number(fd.get("worldSize")), Number(fd.get("border")));
  await prisma.gameServer.updateMany({ where: { id: serverId, guildId }, data: { mapWorldSize: c.worldSize, mapBorder: c.border } });
  const path = `/dashboard/${guildId}/servers/${serverId}`;
  revalidatePath(path);
  back(path, { saved: "grid" });
}

export async function setServerRanked(guildId: string, serverId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const ranked = fd.get("ranked") === "on";
  // Shown as a server card in the KOBA app's server list.
  const listed = fd.get("listed") === "on";
  await prisma.gameServer.updateMany({ where: { id: serverId, guildId }, data: { ranked, listed } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "server.ranked", target: serverId, details: { ranked, listed } } });
  revalidatePath(`/dashboard/${guildId}/servers`);
  back(`/dashboard/${guildId}/servers`, { saved: serverId });
}

// ---------- in-game messages ----------

/** The QR link and promo from a broadcast form, checked by building the code once. */
function qrFields(fd: FormData): { qrUrl: string | null; qrPromo: string } {
  const qrUrl = String(fd.get("qrUrl") ?? "").trim() || null;
  const qrPromo = String(fd.get("qrPromo") ?? "").trim().slice(0, 300);
  if (qrUrl) {
    if (!/^https:\/\//i.test(qrUrl)) throw new UserError("qr_url", "The QR link has to start with https://");
    qrSayCommand(qrUrl, qrPromo);
  }
  return { qrUrl, qrPromo };
}

function checkInGame(message: string, label: string) {
  if (!message.trim()) throw new UserError("empty", `Write the ${label} first.`);
  const len = lengthCheck(message);
  if (len.over) throw new UserError("too_long", len.hint ?? "That message is too long for the game.");
}

export async function sendBroadcast(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/broadcasts`;
  const message = String(fd.get("message") ?? "").trim();
  const ids = fd.getAll("serverIds").map(String);
  const failed: string[] = [];
  try {
    const qr = qrFields(fd);
    if (message || !qr.qrUrl) checkInGame(message, "message");
    const commands = announcementCommands({ message, ...qr }, qr.qrUrl ? await guildQrStyle(guildId) : "blocks");
    const servers = await prisma.gameServer.findMany({ where: { guildId, enabled: true, ...(ids.length ? { id: { in: ids } } : {}) } });
    if (servers.length === 0) throw new UserError("no_server", "Add a game server first.");
    for (const s of servers) {
      const rcon = new WebRcon({ host: s.host, port: s.rconPort, password: decryptSecret(s.rconPasswordEnc), timeoutMs: 8000 });
      try {
        for (const c of commands) await rcon.send(c);
      } catch {
        failed.push(s.name);
      } finally {
        rcon.close();
      }
    }
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "ingame.broadcast", details: { message, qrUrl: qr.qrUrl, servers: servers.map((s) => s.name), failed } } });
    if (failed.length) throw new UserError("rcon", `Couldn't reach ${failed.join(", ")}. Check the server is online.`);
  } catch (e) {
    back(path, { error: errorText(e) });
  }
  back(path, { saved: "sent" });
}

export async function addAnnouncement(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const path = `/dashboard/${guildId}/broadcasts`;
  const message = String(fd.get("message") ?? "").trim().slice(0, 2000);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, select: { id: true } });
  const serverIds = fd.getAll("serverIds").map(String).filter((id) => servers.some((s) => s.id === id));
  const everyMinutes = Math.min(1440, Math.max(5, Number.parseInt(String(fd.get("everyMinutes") ?? "30"), 10) || 30));
  let qr = { qrUrl: null as string | null, qrPromo: "" };
  try {
    qr = qrFields(fd);
    if (message || !qr.qrUrl) checkInGame(message, "announcement");
    if ((await prisma.announcement.count({ where: { guildId } })) >= 20) throw new UserError("too_many", "You can have up to 20 announcements.");
  } catch (e) {
    back(path, { error: errorText(e) });
  }
  await prisma.announcement.create({ data: { guildId, message, everyMinutes, serverIds, ...qr } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "ingame.announcement_add", details: { message, everyMinutes, qrUrl: qr.qrUrl } } });
  revalidatePath(path);
  back(path, { saved: "1" });
}

export async function toggleAnnouncement(guildId: string, id: string) {
  await requireGuild(guildId);
  const a = await prisma.announcement.findFirst({ where: { id, guildId } });
  if (a) await prisma.announcement.update({ where: { id }, data: { enabled: !a.enabled } });
  revalidatePath(`/dashboard/${guildId}/broadcasts`);
}

export async function deleteAnnouncement(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  await prisma.announcement.deleteMany({ where: { id, guildId } });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "ingame.announcement_delete", target: id } });
  revalidatePath(`/dashboard/${guildId}/broadcasts`);
}

// ---------- messages ----------

export async function saveMessageAction(guildId: string, key: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const event = messageEvent(key);
  if (!event) return;
  const path = `/dashboard/${guildId}/messages/${event.feature}`;
  let embed: unknown = null;
  try {
    embed = JSON.parse(String(fd.get("embed") ?? "null"));
  } catch {
    embed = null;
  }
  const channelId = String(fd.get("channelId") ?? "") || null;
  if (channelId && !(await getTextChannels(guildId)).some((c) => c.id === channelId)) back(path, { key, error: "Pick a channel from this Discord." });
  const problem = await saveMessage(guildId, key, {
    ingameEnabled: fd.get("ingameEnabled") === "on",
    ingameTemplate: String(fd.get("ingameTemplate") ?? ""),
    discordEnabled: fd.get("discordEnabled") === "on",
    channelId,
    embed,
  });
  if (problem) back(path, { key, error: problem });
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "message.update", target: key } });
  revalidatePath(path);
  back(path, { key, saved: "1" }, key);
}

export async function resetMessageAction(guildId: string, key: string) {
  const { session } = await requireGuild(guildId);
  const event = messageEvent(key);
  if (!event) return;
  await resetMessage(guildId, key);
  await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "message.reset", target: key } });
  const path = `/dashboard/${guildId}/messages/${event.feature}`;
  revalidatePath(path);
  back(path, { key, saved: "reset" }, key);
}
