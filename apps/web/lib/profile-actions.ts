"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PROFILE_PATH, UserError, can, ensureProfile, getClan, prisma, removeProfileMedia, saveProfileMedia, updateProfile, PROFILE_MEDIA, SOCIALS } from "@kobabot/core";
import { requireGuild, requireSession } from "@/lib/session";

type Kind = "player" | "server" | "clan";

/** Who may edit which page: a player edits their own; a server page needs Manage Server on that Discord. */
async function owned(kind: Kind, key: string) {
  if (kind === "player") {
    const s = await requireSession("/me/profile");
    const p = await ensureProfile("player", s.userId, s.username);
    return { p, userId: s.userId, guildId: null as string | null, back: "/me/profile" };
  }
  if (kind === "clan") {
    // The leader, or a rank with "Edit the clan and its page", edits the clan's page.
    const s = await requireSession("/me/clan");
    const c = await getClan(key);
    if (!c || !can(c, s.userId, "edit")) redirect("/me/clan");
    const p = await ensureProfile("clan", c.id, `[${c.tag}] ${c.name}`);
    return { p, userId: s.userId, guildId: null as string | null, back: "/me/clan/page" };
  }
  const { session, guild } = await requireGuild(key);
  const p = await ensureProfile("server", guild.id, guild.name);
  return { p, userId: session.userId, guildId: guild.id as string | null, back: `/dashboard/${guild.id}/public-page` };
}

const go = (back: string, q: Record<string, string>): never => redirect(`${back}?${new URLSearchParams(q)}`);

export async function saveProfileAction(kind: Kind, key: string, fd: FormData) {
  const { p, userId, guildId, back } = await owned(kind, key);
  try {
    const socials: Record<string, string> = {};
    for (const s of SOCIALS) socials[s.key] = String(fd.get(`social_${s.key}`) ?? "");
    const count = Math.min(30, Number(fd.get("link_count")) || 0);
    const links = Array.from({ length: count }, (_, i) => ({ label: String(fd.get(`link_label_${i}`) ?? ""), url: String(fd.get(`link_url_${i}`) ?? "") }));
    const [op, at] = String(fd.get("op") ?? "").split(":");
    const i = Number(at);
    if (op === "remove" && links[i]) links.splice(i, 1);
    if ((op === "up" || op === "down") && links[i]) {
      const j = op === "up" ? i - 1 : i + 1;
      if (links[j]) [links[i], links[j]] = [links[j]!, links[i]!];
    }
    const saved = await updateProfile(p.id, {
      name: String(fd.get("name") ?? p.name),
      about: String(fd.get("about") ?? ""),
      slug: String(fd.get("slug") ?? p.slug),
      published: fd.get("published") === "on",
      socials,
      links,
    });
    if (guildId) await prisma.auditLog.create({ data: { guildId, actorId: userId, action: "public_page.save", target: saved.slug } });
    revalidatePath(`${PROFILE_PATH[kind]}${saved.slug}`);
  } catch (e) {
    go(back, { error: e instanceof UserError ? e.message : "That couldn't be saved. Try again." });
  }
  go(back, { saved: "1" });
}

export async function uploadProfileMediaAction(kind: Kind, key: string, which: "avatar" | "banner", fd: FormData) {
  const { p, userId, guildId, back } = await owned(kind, key);
  const file = fd.get("file");
  try {
    if (!(file instanceof File) || file.size === 0) throw new UserError("no_file", "Choose a picture first.");
    if (file.size > PROFILE_MEDIA[which].maxBytes) throw new UserError("too_big", `That picture is too big (${PROFILE_MEDIA[which].maxBytes / 1024 / 1024} MB max).`);
    await saveProfileMedia(p.id, which, { guildId, userId, source: "web", purpose: `profile_${which}`, filename: file.name }, new Uint8Array(await file.arrayBuffer()));
    if (guildId) await prisma.auditLog.create({ data: { guildId, actorId: userId, action: `public_page.${which}` } });
    revalidatePath(`${PROFILE_PATH[kind]}${p.slug}`);
  } catch (e) {
    go(back, { error: e instanceof UserError ? e.message : "That picture couldn't be used. Try another." });
  }
  go(back, { saved: which });
}

export async function removeProfileMediaAction(kind: Kind, key: string, which: "avatar" | "banner") {
  const { p, back } = await owned(kind, key);
  await removeProfileMedia(p.id, which);
  revalidatePath(`${PROFILE_PATH[kind]}${p.slug}`);
  go(back, { saved: `${which}-removed` });
}
