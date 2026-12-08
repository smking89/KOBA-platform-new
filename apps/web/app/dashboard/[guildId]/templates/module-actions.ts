"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MODULE_SETS, UserError, composeLayout, enqueueJob, getModule, moduleRemoval, normaliseModules, parseLayout, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const HEX = /^#[0-9a-fA-F]{6}$/;
function go(guildId: string, p: Record<string, string>): never {
  redirect(`/dashboard/${guildId}/templates?${new URLSearchParams(p)}`);
}
const err = (e: unknown) => (e instanceof UserError ? e.message : "Something went wrong. Try again.");

function readForm(fd: FormData) {
  const modules = normaliseModules(fd.getAll("module").map(String));
  const colors: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("color:") && HEX.test(String(v))) colors[k.slice(6)] = String(v).toUpperCase();
  return { modules, colors };
}

/** Builds every chosen module (adds only what's missing) and remembers the choice. */
export async function buildModulesAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const { modules, colors } = readForm(fd);
  const setId = String(fd.get("set") ?? "");
  try {
    const set = MODULE_SETS.find((s) => s.id === setId);
    if (set?.officialTemplateId) {
      const official = process.env.KOBA_OFFICIAL_GUILD_ID;
      if (!official || official !== guildId) throw new UserError("locked", "KOBA HQ is only for the official KOBA Discord.");
      await enqueueJob(guildId, "APPLY_TEMPLATE", { templateId: set.officialTemplateId, postPanels: true }, session.userId);
    } else {
      await enqueueJob(guildId, "APPLY_TEMPLATE", { modules, roleColors: colors, postPanels: fd.get("panels") !== "off" }, session.userId);
      await prisma.guild.update({ where: { id: guildId }, data: { modules, roleColors: colors } });
    }
  } catch (e) {
    go(guildId, { error: err(e) });
  }
  revalidatePath(`/dashboard/${guildId}/templates`);
  go(guildId, { started: "1" });
}

export async function addModuleAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  const guild = await prisma.guild.findUniqueOrThrow({ where: { id: guildId } });
  if (!getModule(id)) go(guildId, { error: "Unknown module." });
  const colors = (guild.roleColors ?? {}) as Record<string, string>;
  await enqueueJob(guildId, "APPLY_TEMPLATE", { modules: [id], roleColors: colors, postPanels: true }, session.userId);
  await prisma.guild.update({ where: { id: guildId }, data: { modules: normaliseModules([...guild.modules, id]) } });
  revalidatePath(`/dashboard/${guildId}/templates`);
  go(guildId, { started: "1" });
}

export async function removeModuleAction(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  const guild = await prisma.guild.findUniqueOrThrow({ where: { id: guildId } });
  const m = getModule(id);
  if (!m || m.required) go(guildId, { error: `${m?.name ?? "That module"} can't be removed.` });
  const plan = moduleRemoval(guild.modules, id);
  await enqueueJob(guildId, "REMOVE_MODULE", { module: id, ...plan }, session.userId);
  await prisma.guild.update({ where: { id: guildId }, data: { modules: guild.modules.filter((x) => x !== id) } });
  revalidatePath(`/dashboard/${guildId}/templates`);
  go(guildId, { started: "1" });
}

/** Saves the wizard choice as one of the owner's templates (modules, colours and the layout). */
export async function saveModulesTemplateAction(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const { modules, colors } = readForm(fd);
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  if (!name) go(guildId, { error: "Give the template a name." });
  const layout = parseLayout(composeLayout(modules, colors));
  const description = `Modules: ${modules.map((m) => getModule(m)!.name).join(", ")}`;
  await prisma.guildTemplate.upsert({
    where: { guildId_name: { guildId, name } },
    create: { guildId, name, description, layout, modules, roleColors: colors, createdBy: session.userId },
    update: { description, layout, modules, roleColors: colors },
  });
  revalidatePath(`/dashboard/${guildId}/templates`);
  go(guildId, { saved: name });
}
