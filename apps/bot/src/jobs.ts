import { ChannelType, type Client, type Guild } from "discord.js";
import {
  canUseTemplate,
  claimNextJob,
  failStaleJobs,
  finishJob,
  getPrebuiltTemplate,
  parseBackup,
  deliverOrder,
  ordersToDeliver,
  parseLayout,
  prisma,
  rankTick,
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
    } catch (e) {
      console.error("Order loop error", e);
    } finally {
      delivering = false;
    }
  }, 120_000).unref();
  setInterval(() => void rankTick().catch((e) => console.error("Rank tick error", e)), 300_000).unref();
}

async function runJob(client: Client<true>, job: GuildJob) {
  const guild = client.guilds.cache.get(job.guildId);
  try {
    if (!guild) throw new Error("KOBAbot is no longer in this server");
    const payload = job.payload as Record<string, unknown>;
    if (job.type === "APPLY_TEMPLATE") {
      const layout = await templateLayout(job.guildId, payload);
      const report = await applyLayout(guild, layout, { postPanels: payload.postPanels !== false });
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
  if (typeof payload.customTemplateId === "string") {
    const t = await prisma.guildTemplate.findFirst({ where: { id: payload.customTemplateId, guildId } });
    if (!t) throw new Error("Template not found");
    return parseLayout(t.layout);
  }
  throw new Error("No template given");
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
