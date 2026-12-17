"use server";

import { redirect } from "next/navigation";
import { UserError, WebRcon, createQrCode, decryptSecret, guildQrStyle, prisma, qrGameSayCommand } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

/**
 * Sends a link made in the free QR maker into game chat. Rust can only show text, so the code goes in as one
 * colour. The link is saved as a tracked code in that Discord server first: the short /q/ link keeps the in-game
 * code small enough to scan, and scans are counted in the dashboard.
 */
export async function sendFreeQrToGame(fd: FormData) {
  const [guildId = "", serverId = ""] = String(fd.get("target") ?? "").split(":");
  const url = String(fd.get("url") ?? "");
  const promo = String(fd.get("promo") ?? "").slice(0, 300);
  let design: Record<string, unknown> = {};
  try {
    const d = JSON.parse(String(fd.get("design") ?? "{}"));
    if (d && typeof d === "object" && !Array.isArray(d)) design = { ...d, logo: d.logo === "image" ? "none" : d.logo };
  } catch {
    /* default look */
  }
  const back = (params: Record<string, string>): never => redirect(`/tools/qr/game?${new URLSearchParams({ url, promo, ...params })}`);
  if (!guildId || !serverId) back({ error: "Pick a game server." });
  const { session } = await requireGuild(guildId);
  let codeId = "";
  try {
    const s = await prisma.gameServer.findFirst({ where: { guildId, id: serverId } });
    if (!s) throw new UserError("no_server", "Pick a game server.");
    const existing = await prisma.qrCode.findFirst({ where: { guildId, kind: "url", content: { equals: { url } } } });
    const code = existing ?? (await createQrCode(guildId, session.userId, { name: `In game: ${url.replace(/^https?:\/\//, "").slice(0, 48)}`, kind: "url", content: { url }, design }, null));
    codeId = code.id;
    const short = `${(process.env.WEB_URL ?? "").replace(/\/$/, "")}/q/${code.slug}`;
    const command = qrGameSayCommand(short, promo, await guildQrStyle(guildId));
    let rcon: WebRcon | null = null;
    try {
      rcon = new WebRcon({ host: s.host, port: s.rconPort, password: decryptSecret(s.rconPasswordEnc), timeoutMs: 8000 });
      await rcon.send(command);
    } catch {
      throw new UserError("rcon", `Couldn't reach ${s.name}. Check the server is online and its RCON password.`);
    } finally {
      rcon?.close();
    }
    await prisma.auditLog.create({ data: { guildId, actorId: session.userId, action: "qr.ingame", details: { id: code.id, servers: [s.name], from: "free-tool" } } });
  } catch (e) {
    if (e instanceof UserError) back({ error: e.message });
    throw e;
  }
  redirect(`/dashboard/${guildId}/qr?sent=${codeId}`);
}
