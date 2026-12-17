"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, WebRcon, createQrCode, decryptSecret, prisma, qrLogoFromUpload, qrSayCommand, updateQrCode } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

const page = (guildId: string) => `/dashboard/${guildId}/qr`;
const shortLink = (slug: string) => `${(process.env.WEB_URL ?? "").replace(/\/$/, "")}/q/${slug}`;

function back(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params)}`);
}

function errorText(e: unknown): string {
  if (e instanceof UserError) return e.message;
  throw e;
}

function json(fd: FormData, key: string): Record<string, unknown> {
  try {
    const v = JSON.parse(String(fd.get(key) ?? "{}"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** Saves a new tracked code, or changes one (its short link never changes). */
export async function saveQr(guildId: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const id = String(fd.get("id") ?? "");
  const design = json(fd, "design");
  const input = { name: String(fd.get("name") ?? ""), kind: String(fd.get("kind") ?? ""), content: json(fd, "content"), design };
  let savedId = id;
  try {
    // A new picture is checked and redrawn; "keep" leaves the old one; no picture logo clears it.
    let logo: string | null | undefined = undefined;
    const file = fd.get("logoFile");
    if (design.logo === "image" && file instanceof File && file.size > 0 && fd.get("keepPicture") !== "1") {
      if (file.size > 2 * 1024 * 1024) throw new UserError("qr_logo", "That picture is too big (2 MB max).");
      logo = await qrLogoFromUpload({ guildId, userId: session.userId, filename: file.name }, new Uint8Array(await file.arrayBuffer()));
    } else if (design.logo !== "image") logo = null;
    if (id) await updateQrCode(guildId, id, input, logo);
    else savedId = (await createQrCode(guildId, session.userId, input, logo ?? null)).id;
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: id ? "qr.update" : "qr.create", details: { id: savedId, kind: input.kind } } });
  } catch (e) {
    back(page(guildId), { ...(id ? { edit: id } : { new: "1" }), error: errorText(e) });
  }
  revalidatePath(page(guildId));
  back(page(guildId), { saved: savedId });
}

export async function toggleQr(guildId: string, id: string) {
  await requireGuild(guildId);
  const row = await prisma.qrCode.findFirst({ where: { id, guildId }, select: { enabled: true } });
  if (row) await prisma.qrCode.update({ where: { id }, data: { enabled: !row.enabled } });
  revalidatePath(page(guildId));
}

export async function deleteQr(guildId: string, id: string) {
  const { session } = await requireGuild(guildId);
  const { count } = await prisma.qrCode.deleteMany({ where: { id, guildId } });
  if (count) await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "qr.delete", details: { id } } });
  revalidatePath(page(guildId));
}

/** Shows the code's short link as a QR in game chat now (the same text QR as Broadcasts). */
export async function sendQrToGame(guildId: string, id: string, fd: FormData) {
  const { session } = await requireGuild(guildId);
  const promo = String(fd.get("promo") ?? "").slice(0, 300);
  const ids = fd.getAll("serverIds").map(String);
  const failed: string[] = [];
  try {
    const row = await prisma.qrCode.findFirst({ where: { id, guildId } });
    if (!row) throw new UserError("qr_missing", "That QR code is gone.");
    const command = qrSayCommand(shortLink(row.slug), promo);
    const servers = await prisma.gameServer.findMany({ where: { guildId, enabled: true, ...(ids.length ? { id: { in: ids } } : {}) } });
    if (!servers.length) throw new UserError("no_server", "Add a game server first.");
    for (const s of servers) {
      const rcon = new WebRcon({ host: s.host, port: s.rconPort, password: decryptSecret(s.rconPasswordEnc), timeoutMs: 8000 });
      try {
        await rcon.send(command);
      } catch {
        failed.push(s.name);
      } finally {
        rcon.close();
      }
    }
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "qr.ingame", details: { id, servers: servers.map((s) => s.name), failed } } });
    if (failed.length) throw new UserError("rcon", `Couldn't reach ${failed.join(", ")}. Check the server is online.`);
  } catch (e) {
    back(page(guildId), { error: errorText(e) });
  }
  back(page(guildId), { sent: id });
}

/** Repeats the code in game on a timer, as a Broadcasts announcement. */
export async function repeatQrInGame(guildId: string, id: string, fd: FormData) {
  await requireGuild(guildId);
  const row = await prisma.qrCode.findFirst({ where: { id, guildId } });
  if (!row) back(page(guildId), { error: "That QR code is gone." });
  const everyMinutes = Math.min(1440, Math.max(5, Number.parseInt(String(fd.get("everyMinutes") ?? "30"), 10) || 30));
  const promo = String(fd.get("promo") ?? "").slice(0, 300);
  try {
    qrSayCommand(shortLink(row.slug), promo); // checks the promo words fit
  } catch (e) {
    back(page(guildId), { error: errorText(e) });
  }
  await prisma.announcement.create({ data: { guildId, message: "", qrUrl: shortLink(row.slug), qrPromo: promo, everyMinutes } });
  revalidatePath(`/dashboard/${guildId}/broadcasts`);
  back(page(guildId), { repeating: id });
}
