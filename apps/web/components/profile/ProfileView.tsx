import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import { SOCIALS, type Socials } from "@kobabot/core/socials";
import { SocialIcon } from "../SocialIcon";

export type ProfileCard = {
  id: string;
  kind: "player" | "server" | "clan";
  slug: string;
  name: string;
  about: string;
  avatarSha: string | null;
  bannerSha: string | null;
  socials: Socials;
  /** Discord user id, guild id or clan id. */
  ownerKey?: string;
};

const KIND_CHIP = { player: "Player page", server: "Server page", clan: "Clan page" } as const;
const CREATE = { player: { href: "/me/profile", label: "Make your player page" }, server: { href: "/dashboard", label: "Create your server page" }, clan: { href: "/wiki/public-pages", label: "Make your clan page" } } as const;

export const mediaSrc = (p: Pick<ProfileCard, "id" | "avatarSha" | "bannerSha">, which: "avatar" | "banner") => {
  const sha = which === "avatar" ? p.avatarSha : p.bannerSha;
  return sha ? `/api/profile-media/${p.id}/${which}?v=${sha}` : null;
};

/**
 * A public page, laid out like the old koba.games server page: a big hero card (banner, round avatar over its edge,
 * name with a page chip, @handle, about, every social logo, the live count), sections below, then "Powered by KOBA".
 * Social logos that aren't set stay grey and aren't links.
 */
export function ProfileView({
  p,
  children,
  fallbackAvatar,
  line,
  live,
  preview,
}: {
  p: ProfileCard;
  children?: ReactNode;
  fallbackAvatar?: string | null;
  /** Small text after the handle, e.g. "Rust Console · 2 servers". */
  line?: string;
  /** Players online now (server pages). */
  live?: { online: number; on: boolean } | null;
  /** In the editor: nothing is a link. */
  preview?: boolean;
}) {
  const banner = mediaSrc(p, "banner");
  const avatar = mediaSrc(p, "avatar") ?? fallbackAvatar ?? null;
  const H = preview ? "h2" : "h1";
  return (
    <div className="min-w-0">
      <section className="overflow-hidden rounded-[26px] border border-line bg-surface shadow-[0_28px_70px_-32px_#000]">
        {/* No colour behind an uploaded banner, so see-through pictures stay see-through. */}
        <div className={`aspect-[3/1] w-full ${banner ? "" : "bg-[linear-gradient(135deg,#17224d,#0a1433_60%,#050d22)]"}`}>
          {banner ? <img src={banner} alt="" width={1500} height={500} fetchPriority="high" className="block h-full w-full object-cover" /> : null}
        </div>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 px-4 pb-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5 sm:px-7">
          <div className="-mt-9 size-[84px] shrink-0 overflow-hidden rounded-full border-4 border-surface bg-koba-black shadow-[0_12px_28px_-12px_rgba(0,0,0,.9)] sm:-mt-12 sm:size-[112px]">
            {avatar ? (
              <img src={avatar} alt={`${p.name} avatar`} width={112} height={112} className="block h-full w-full object-cover" />
            ) : (
              <span className="grid h-full w-full place-items-center">
                <Image src="/flame.png" alt="" width={48} height={48} className="opacity-90" />
              </span>
            )}
          </div>
          <div className="min-w-0 pt-3 sm:pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <H className="font-display text-[23px] leading-tight font-bold [overflow-wrap:anywhere] text-white sm:text-[32px]">{p.name}</H>
              <span className="rounded-md border border-koba-gold/50 px-2 py-0.5 font-display text-[10px] font-bold tracking-[0.09em] text-koba-gold uppercase">{KIND_CHIP[p.kind]}</span>
            </div>
            <p className="mt-0.5 truncate font-mono text-xs text-muted">
              @{p.slug}
              {line ? <span className="ml-1.5 border-l border-line pl-2 font-sans text-[11px]">{line}</span> : null}
            </p>
          </div>
          {live ? (
            <p className="col-span-2 mt-3 inline-flex items-center gap-2 justify-self-start rounded-full border border-line bg-koba-black/50 px-3 py-1.5 text-xs text-soft sm:col-span-1 sm:mt-5">
              <span className={`size-2 rounded-full ${live.on ? "bg-koba-green" : "bg-muted"}`} />
              <span>
                <strong className="font-mono text-white">{live.online}</strong> online now
              </span>
            </p>
          ) : null}
          <div className="col-span-2 sm:col-span-3 sm:pl-[132px]">
            {p.about ? <p className="mt-3 max-w-[680px] text-sm leading-relaxed whitespace-pre-line text-soft [overflow-wrap:anywhere]">{p.about}</p> : null}
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Social links">
              {SOCIALS.map((s) => {
                const url = p.socials[s.key];
                const tile = "grid size-11 place-items-center rounded-xl border bg-koba-black";
                return (
                  <li key={s.key}>
                    {url && !preview ? (
                      <Link href={url} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={s.label} title={s.label} className={`${tile} border-line transition hover:-translate-y-px hover:border-white/40`}>
                        <SocialIcon name={s.key} />
                      </Link>
                    ) : (
                      <span title={url ? s.label : `${s.label} not set`} className={`${tile} ${url ? "border-line" : "border-line/60 opacity-60"}`}>
                        <SocialIcon name={s.key} on={Boolean(url)} />
                        <span className="sr-only">{url ? s.label : `${s.label} not set`}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>
      {children}
      {preview ? null : (
        <div className="mt-5 flex items-center justify-between gap-3 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            Powered by <Image src="/flame.png" alt="" width={16} height={16} /> <strong className="font-display tracking-[0.12em] text-soft">KOBA</strong>
          </span>
          <Link href={CREATE[p.kind].href} className="inline-flex min-h-11 items-center font-bold text-white underline">
            {CREATE[p.kind].label}
          </Link>
        </div>
      )}
    </div>
  );
}

/** A section below the hero, like the old page: small gold kicker, title, then content. */
export function ProfileSection({ kicker, title, note, children }: { kicker: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mt-4 rounded-[20px] border border-line bg-surface p-4 sm:p-6">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="font-display text-[10px] font-bold tracking-[0.13em] text-koba-gold uppercase">{kicker}</p>
          <h2 className="mt-1 font-display text-xl font-bold text-white">{title}</h2>
        </div>
        {note ? <p className="text-right text-[11px] text-muted">{note}</p> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}
