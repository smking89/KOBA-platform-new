import type { Metadata } from "next";
import { isOfficialGuild, profileBySlug, profileLinks, profileSocials, type ProfileKind } from "@kobabot/core";
import type { ProfileCard, ProfileExtrasView } from "./ProfileView";
import { pageFor } from "./page-data";

/** Loads a published page by its address, shaped for ProfileView. */
export async function loadProfile(kind: ProfileKind, slug: string): Promise<ProfileCard | null> {
  const p = await profileBySlug(kind, slug);
  if (!p) return null;
  return { id: p.id, kind, slug: p.slug, name: p.name, about: p.about, avatarSha: p.avatarSha, bannerSha: p.bannerSha, socials: profileSocials(p), links: profileLinks(p), ownerKey: p.ownerKey, verified: kind === "server" && isOfficialGuild(p.ownerKey) };
}

export function profileMeta(p: ProfileCard | null, what: string): Metadata {
  if (!p) return { title: `No ${what} here` };
  const image = p.bannerSha ? `/api/profile-media/${p.id}/banner?v=${p.bannerSha}` : undefined;
  return { title: `${p.name} · KOBA`, description: p.about.slice(0, 160) || `${p.name} on KOBA.`, openGraph: image ? { images: [image] } : undefined };
}

export type ProfileExtras = ProfileExtrasView;

/** The header extras (meta line, auto buttons) and the cards under the header, from real data. */
export const profileExtras = (kind: ProfileKind, ownerKey: string, viewer: string | null = null): Promise<ProfileExtras> => pageFor(kind, ownerKey, viewer);
