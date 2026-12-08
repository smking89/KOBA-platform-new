import type { PublicProfile } from "@prisma/client";
import { prisma } from "./db";
import { UserError } from "./errors";
import { cleanLinks, cleanSocials, type ProfileLink, type Socials } from "./socials";
import { PROFILE_MEDIA, checkUpload, type UploadContext } from "./uploads";

export type ProfileKind = "player" | "server" | "clan";
export const PROFILE_KINDS: ProfileKind[] = ["player", "server", "clan"];
/** Where each kind of page lives on the site. */
export const PROFILE_PATH: Record<ProfileKind, string> = { player: "/p/", server: "/s/", clan: "/c/" };

/** Words a page address can't be. */
export const RESERVED_SLUGS = new Set([
  "admin", "api", "app", "dashboard", "developer", "help", "koba", "kobabot", "login", "logout", "maps", "market", "me", "new",
  "official", "settings", "staff", "support", "tools", "wiki", "www", "kits", "play", "rivals", "shop", "store", "edit",
]);
const SLUG = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;

/** Turns a name into a page address (lowercase, dashes), at least 3 characters. */
export function slugify(name: string): string {
  const s = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/g, "");
  return s.length >= 3 ? s : `${s || "page"}-${Math.random().toString(36).slice(2, 6)}`;
}

export function checkSlug(slug: string): string {
  const s = slug.trim().toLowerCase();
  if (!SLUG.test(s)) throw new UserError("bad_slug", "Page addresses are 3 to 32 letters, numbers or dashes, and can't start or end with a dash.");
  if (RESERVED_SLUGS.has(s)) throw new UserError("reserved_slug", "That page address is taken. Try another.");
  return s;
}

async function freeSlug(base: string): Promise<string> {
  let slug = RESERVED_SLUGS.has(base) ? `${base}-1` : base;
  for (let n = 2; await prisma.publicProfile.findUnique({ where: { slug }, select: { id: true } }); n++) slug = `${base.slice(0, 28)}-${n}`;
  return slug;
}

/** The page for this player, server or clan, made on first use. */
export async function ensureProfile(kind: ProfileKind, ownerKey: string, name: string): Promise<PublicProfile> {
  const found = await prisma.publicProfile.findUnique({ where: { kind_ownerKey: { kind, ownerKey } } });
  if (found) return found;
  const slug = await freeSlug(slugify(name));
  return prisma.publicProfile.upsert({ where: { kind_ownerKey: { kind, ownerKey } }, update: {}, create: { kind, ownerKey, slug, name: name.slice(0, 60) || "KOBA" } });
}

export function profileBySlug(kind: ProfileKind, slug: string) {
  return prisma.publicProfile.findFirst({ where: { kind, slug: slug.toLowerCase(), published: true } });
}

/** Saves the page's words, address and social links. */
export async function updateProfile(id: string, input: { name?: string; about?: string; slug?: string; published?: boolean; socials?: Record<string, unknown>; links?: { label?: unknown; url?: unknown }[] }) {
  const data: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const name = input.name.replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 60) throw new UserError("bad_name", "Names are 2 to 60 characters.");
    data.name = name;
  }
  if (input.about !== undefined) {
    const about = input.about.replace(/\r/g, "").trim();
    if (about.length > 600) throw new UserError("bad_about", "The about text is 600 characters at most.");
    data.about = about;
  }
  if (input.slug !== undefined) {
    const slug = checkSlug(input.slug);
    const taken = await prisma.publicProfile.findUnique({ where: { slug }, select: { id: true } });
    if (taken && taken.id !== id) throw new UserError("slug_taken", "That page address is taken. Try another.");
    data.slug = slug;
  }
  if (input.published !== undefined) data.published = input.published;
  if (input.socials) {
    const { socials, error } = cleanSocials(input.socials);
    if (error) throw new UserError("bad_social", error);
    data.socials = socials;
  }
  if (input.links) {
    const { links, error } = cleanLinks(input.links);
    if (error) throw new UserError("bad_link", error);
    data.links = links;
  }
  return prisma.publicProfile.update({ where: { id }, data });
}

/** Checks, scans and redraws an avatar or banner, then saves it. Animated GIFs stay animated. */
export async function saveProfileMedia(id: string, which: "avatar" | "banner", ctx: UploadContext, bytes: Uint8Array) {
  const checked = await checkUpload({ ...ctx, purpose: `profile_${which}` }, bytes, which);
  if (checked.kind !== which) throw new UserError("upload_rejected", "That picture couldn't be used.");
  const sha = checked.sha256.slice(0, 16);
  await prisma.publicProfile.update({ where: { id }, data: which === "avatar" ? { avatar: new Uint8Array(checked.webp), avatarSha: sha } : { banner: new Uint8Array(checked.webp), bannerSha: sha } });
  return { sha, animated: checked.animated, width: checked.width, height: checked.height };
}

export async function removeProfileMedia(id: string, which: "avatar" | "banner") {
  await prisma.publicProfile.update({ where: { id }, data: which === "avatar" ? { avatar: null, avatarSha: null } : { banner: null, bannerSha: null } });
}

export function profileLinks(p: Pick<PublicProfile, "links">): ProfileLink[] {
  return Array.isArray(p.links) ? (p.links as ProfileLink[]).filter((l) => l && typeof l.url === "string" && typeof l.label === "string") : [];
}

export function profileSocials(p: Pick<PublicProfile, "socials">): Socials {
  return p.socials && typeof p.socials === "object" ? (p.socials as Socials) : {};
}

/** Plain-words limits shown beside the upload boxes. */
export const MEDIA_HINT = {
  avatar: `JPEG, PNG or GIF (animated GIFs stay animated). At least ${PROFILE_MEDIA.avatar.minW}x${PROFILE_MEDIA.avatar.minH}, up to ${PROFILE_MEDIA.avatar.maxSide}x${PROFILE_MEDIA.avatar.maxSide} and ${PROFILE_MEDIA.avatar.maxBytes / 1024 / 1024} MB. Shown square.`,
  banner: `JPEG, PNG or GIF (animated GIFs stay animated). At least ${PROFILE_MEDIA.banner.minW}x${PROFILE_MEDIA.banner.minH}, up to ${PROFILE_MEDIA.banner.maxSide}x${PROFILE_MEDIA.banner.maxSide} and ${PROFILE_MEDIA.banner.maxBytes / 1024 / 1024} MB. Shown 3:1.`,
};
