import { ChannelType, type Client, type Guild } from "discord.js";
import {
  canUseTemplate,
  composeLayout,
  claimNextJob,
  failStaleJobs,
  finishJob,
  getPrebuiltTemplate,
  parseBackup,
  deliverOrder,
  ordersToDeliver,
  ordersToPayOut,
  creatorSalesToPayOut,
  payOutCreatorSale,
  purgeKitImages,
  deliverWebhooks,
  purgeWebhookLog,
  payOutOrder,
  parseLayout,
  parseTimeRoles,
  prisma,
  rankTick,
  recheckVerifiedAccountsIfDue,
  restoreConfig,
  type GuildJob,
  type Layout,
} from "@kobabot/core";
import { applyLayout } from "./layout";

/** Runs template and restore jobs that owners start from the dashboard. One at a time. */
export function startJobLoop(client: Client<true>) {
  let running = false;
  void failStaleJobs();
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const job = await claimNextJob([...client.guilds.cache.keys()]);
      if (job) await runJob(client, job);
    } catch (e) {
      console.error("Job loop error", e);
    } finally {
      running = false;
    }
  }, 5_000);
  startMarketLoops();
}

/** Retries paid marketplace orders that were not delivered yet, and refreshes rankings. */
function startMarketLoops() {
  let delivering = false;
  setInterval(async () => {
    if (delivering) return;
    delivering = true;
    try {
      for (const o of await ordersToDeliver()) await deliverOrder(o.id).catch((e) => console.warn(`order ${o.id}:`, e?.message ?? e));
      // Cart orders: sellers are paid by transfer after delivery. Retry any that failed.
      for (const o of await ordersToPayOut()) await payOutOrder(o.id).catch((e) => console.warn(`payout ${o.id}:`, e?.message ?? e));
      // Creator cosmetics sold in the KOBA shop whose creator wasn't paid yet.
      for (const p of await creatorSalesToPayOut()) await payOutCreatorSale(p.id).catch((e) => console.warn(`creator payout ${p.id}:`, e?.message ?? e));
    } catch (e) {
      console.error("Order loop error", e);
    } finally {
      delivering = false;
    }
  }, 120_000).unref();
  setInterval(() => void rankTick().catch((e) => console.error("Rank tick error", e)), 300_000).unref();
  // Verified accounts: everyone is re-checked monthly (koba), so an account that stops meeting the rule loses the badge.
  setInterval(() => void recheckVerifiedAccountsIfDue().catch((e) => console.error("Verification recheck error", e)), 86_400_000).unref();
  // Developer webhooks: send due events every 30 s (retries back off), and drop logs older than 30 days.
  setInterval(() => void deliverWebhooks().catch((e) => console.error("Webhook delivery error", e)), 30_000).unref();
  setInterval(() => void purgeWebhookLog().catch((e) => console.error("Webhook log purge error", e)), 86_400_000).unref();
  // Made kit pictures hold Rust item art: delete any older than an hour (made again when next viewed).
  setInterval(() => void purgeKitImages().catch((e) => console.error("Kit picture purge error", e)), 600_000).unref();
}

async function runJob(client: Client<true>, job: GuildJob) {
  const guild = client.guilds.cache.get(job.guildId);
  try {
    if (!guild) throw new Error("KOBAbot is no longer in this server");
    const payload = job.payload as Record<string, unknown>;
    if (job.type === "APPLY_TEMPLATE") {
      const layout = await templateLayout(job.guildId, payload);
      const report = await applyLayout(guild, layout, { postPanels: payload.postPanels !== false });
      if (Array.isArray(payload.modules)) {
        try {
          const filled = await fillOnboardingDefaults(guild);
          if (filled.length) report.created.push(`Onboarding: ${filled.join(", ")}`);
        } catch (e) {
          report.failed.push(`Onboarding defaults: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
        }
      }
      await finishJob(job.id, true, { ...report });
      return;
    }
    if (job.type === "RESTORE") {
      const backup = parseBackup(payload.backup);
      const result: Record<string, unknown> = {};
      if (payload.serverName && backup.guild.name && backup.guild.name !== guild.name) {
        await guild.setName(backup.guild.name, "KOBAbot restore");
        result.renamed = backup.guild.name;
      }
      if (payload.layout && backup.layout) result.layout = await applyLayout(guild, backup.layout, { postPanels: false });
      if (payload.config) result.config = await restoreConfig(guild.id, backup, await idMaps(guild));
      await finishJob(job.id, true, result as object);
      return;
    }
    if (job.type === "REMOVE_MODULE") {
      await finishJob(job.id, true, await removeModule(guild, payload));
      return;
    }
    throw new Error(`Unknown job type ${job.type}`);
  } catch (e) {
    console.error(`Job ${job.id} failed`, e);
    await finishJob(job.id, false, { error: e instanceof Error ? e.message.slice(0, 300) : String(e) });
  }
}

async function templateLayout(guildId: string, payload: Record<string, unknown>): Promise<Layout> {
  if (typeof payload.templateId === "string") {
    const t = getPrebuiltTemplate(payload.templateId);
    if (!t) throw new Error("Template not found");
    if (!canUseTemplate(t, guildId)) throw new Error("This template is only for the official KOBA Discord");
    return t.layout;
  }
  if (Array.isArray(payload.modules)) {
    const colors = (payload.roleColors && typeof payload.roleColors === "object" ? payload.roleColors : {}) as Record<string, string>;
    return parseLayout(composeLayout(payload.modules.map(String), colors));
  }
  if (typeof payload.customTemplateId === "string") {
    const t = await prisma.guildTemplate.findFirst({ where: { id: payload.customTemplateId, guildId } });
    if (!t) throw new Error("Template not found");
    return parseLayout(t.layout);
  }
  throw new Error("No template given");
}

/**
 * After a module build, points onboarding at the template's #welcome channel, Verified role and
 * Regular (7 days) and Veteran (30 days) time roles. Only fills settings that are still blank,
 * so it never overwrites what the owner chose.
 */
async function fillOnboardingDefaults(guild: Guild): Promise<string[]> {
  const { roleId, channelId } = await idMaps(guild);
  const s = await prisma.onboardingSettings.findUnique({ where: { guildId: guild.id } });
  const data: {
    welcomeChannelId?: string;
    welcomeOn?: boolean;
    verifiedRoleId?: string;
    verifyOn?: boolean;
    timeRoles?: { roleId: string; minutes: number }[];
    platformOn?: boolean;
    xboxRoleId?: string;
    playstationRoleId?: string;
    steamRoleId?: string;
  } = {};
  const filled: string[] = [];
  const welcome = channelId("welcome");
  if (welcome && !s?.welcomeChannelId) {
    data.welcomeChannelId = welcome;
    if (!s?.welcomeOn) data.welcomeOn = true;
    filled.push("welcome messages in #welcome");
  }
  const verified = roleId("Verified");
  if (verified && !s?.verifiedRoleId) {
    data.verifiedRoleId = verified;
    if (!s?.verifyOn) data.verifyOn = true;
    filled.push("Verify button gives Verified");
  }
  const regular = roleId("Regular");
  const veteran = roleId("Veteran");
  if (regular && veteran && !parseTimeRoles(s?.timeRoles).length) {
    data.timeRoles = [
      { roleId: regular, minutes: 7 * 24 * 60 },
      { roleId: veteran, minutes: 30 * 24 * 60 },
    ];
    filled.push("Regular after 7 days, Veteran after 30");
  }
  const xbox = roleId("Xbox");
  const ps = roleId("PlayStation");
  const steam = roleId("Steam");
  if (xbox && ps && steam && !s?.xboxRoleId && !s?.playstationRoleId && !s?.steamRoleId) {
    Object.assign(data, { xboxRoleId: xbox, playstationRoleId: ps, steamRoleId: steam });
    if (!s?.platformOn) data.platformOn = true;
    filled.push("Where do you play? gives Xbox, PlayStation or Steam");
  }
  if (!filled.length) return [];
  await prisma.onboardingSettings.upsert({
    where: { guildId: guild.id },
    create: { guildId: guild.id, ...data },
    update: data,
  });
  return filled;
}

/** Name → id lookups for restoring config, after any layout was applied. */
async function idMaps(guild: Guild) {
  const roles = await guild.roles.fetch();
  const channels = await guild.channels.fetch();
  return {
    roleId: (name: string) => roles.find((r) => r.name.toLowerCase() === name.toLowerCase())?.id ?? null,
    channelId: (name: string) =>
      channels.find((c) => !!c && c.type !== ChannelType.GuildCategory && c.name.toLowerCase() === name.toLowerCase())?.id ?? null,
  };
}

/** Deletes the channels a removed module made (matched by category and name), then its empty categories. Roles stay. */
async function removeModule(guild: Guild, payload: Record<string, unknown>) {
  const report = { deleted: [] as string[], kept: [] as string[], failed: [] as string[] };
  const channels = (Array.isArray(payload.channels) ? payload.channels : []) as { category: string; name: string; type: string }[];
  const categories = (Array.isArray(payload.categories) ? payload.categories : []).map(String);
  const all = await guild.channels.fetch();
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const typeOf = (t: string) => (t === "voice" ? ChannelType.GuildVoice : t === "announcement" ? ChannelType.GuildAnnouncement : ChannelType.GuildText);
  for (const c of channels) {
    const parent = all.find((x) => !!x && x.type === ChannelType.GuildCategory && same(x.name, c.category));
    const ch = all.find((x) => !!x && x.parentId === parent?.id && x.type === typeOf(c.type) && same(x.name, c.name));
    if (!parent || !ch) {
      report.kept.push(`#${c.name} (not found)`);
      continue;
    }
    try {
      await ch.delete("KOBAbot: module removed");
      report.deleted.push(`#${c.name}`);
    } catch (e) {
      report.failed.push(`#${c.name}: ${e instanceof Error ? e.message.slice(0, 100) : "error"}`);
    }
  }
  const after = await guild.channels.fetch();
  for (const name of categories) {
    const cat = after.find((x) => !!x && x.type === ChannelType.GuildCategory && same(x.name, name));
    if (!cat) continue;
    if (after.some((x) => !!x && x.parentId === cat.id)) {
      report.kept.push(`${name} (still has channels)`);
      continue;
    }
    try {
      await cat.delete("KOBAbot: module removed");
      report.deleted.push(name);
    } catch (e) {
      report.failed.push(`${name}: ${e instanceof Error ? e.message.slice(0, 100) : "error"}`);
    }
  }
  return report;
}
