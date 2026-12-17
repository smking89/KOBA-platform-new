import { KobaBoost } from "@/components/boost/KobaBoost";
import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import { SOCIALS, type ProfileLink, type Socials } from "@kobabot/core/socials";
import { Icon, type IconName } from "../Icon";
import { SocialIcon } from "../SocialIcon";
import { ProfileCards } from "./ProfileCards";
import { openChatAction } from "@/lib/dm-actions";
import type { Card } from "./page-data";

export type ProfileCard = {
  id: string;
  kind: "player" | "server" | "clan";
  slug: string;
  name: string;
  about: string;
  avatarSha: string | null;
  bannerSha: string | null;
  socials: Socials;
  links: ProfileLink[];
  /** Discord user id, guild id or clan id. */
  ownerKey?: string;
  /** The blue checkmark: only the official KOBA server (KOBA_OFFICIAL_GUILD_ID), set on the server, never by a user. */
  verified?: boolean;
};

/** A button KOBA adds itself (e.g. a game server's live map), shown after the owner's own buttons. */
export type AutoLink = { label: string; sub?: string; href: string; icon?: IconName };
export type ProfileExtrasView = { meta?: string; autoLinks?: AutoLink[]; cards?: Card[] };

const KIND_CHIP = { player: "Player", server: "Server", clan: "Clan" } as const;
const CREATE = { player: { href: "/me/profile", label: "Make your own page" }, server: { href: "/dashboard", label: "Make your server's page" }, clan: { href: "/me/clan", label: "Make your clan's page" } } as const;

export const mediaSrc = (p: Pick<ProfileCard, "id" | "avatarSha" | "bannerSha">, which: "avatar" | "banner") => {
  const sha = which === "avatar" ? p.avatarSha : p.bannerSha;
  return sha ? `/api/profile-media/${p.id}/${which}?v=${sha}` : null;
};

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

const BUTTON = "flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 border-white/15 bg-[linear-gradient(180deg,#1d3a9a,#16286e)] px-4 py-3 text-left shadow-[0_6px_0_#0b1640] transition active:translate-y-[3px] active:shadow-[0_3px_0_#0b1640]";

/**
 * A public page: the Linktree header (banner, round avatar, name and chip, @handle, bio, bare social logos that are grey
 * when not set, full-width link buttons in the owner's order), then the template's cards in one column: score,
 * progression, stats, badges, rankings, history, achievements and the rest, per page type (see page-data.ts).
 */
export function ProfileView({ p, children, fallbackAvatar, meta, cards = [], autoLinks = [], preview }: { p: ProfileCard; children?: ReactNode; fallbackAvatar?: string | null; preview?: boolean } & ProfileExtrasView) {
  const banner = mediaSrc(p, "banner");
  const avatar = mediaSrc(p, "avatar") ?? fallbackAvatar ?? null;
  const H = preview ? "h2" : "h1";
  return (
    <div className="mx-auto w-full max-w-md min-w-0">
      <div data-boost-card className="relative rounded-[22px]">
      {/* No colour is painted behind an uploaded banner, so see-through pictures stay see-through. */}
      {banner ? (
        <img src={banner} alt="" width={1500} height={500} fetchPriority="high" className="block aspect-[3/1] w-full rounded-[22px] object-cover" />
      ) : (
        <div className="aspect-[3/1] w-full rounded-[22px] bg-[linear-gradient(135deg,#f80801,#7a1060_55%,#17224d)]" />
      )}
        {!preview && p.ownerKey ? <KobaBoost boostKey={`${p.kind}:${p.ownerKey}`} title={p.name} className="absolute top-2 right-2" /> : null}
      </div>

      {/* The banner wrapper is positioned, so the avatar needs its own layer to sit on top of the banner edge. */}
      <div className="-mt-14 text-center">
        <span className="relative z-10 mx-auto block size-28 overflow-hidden rounded-full border-4 border-koba-black bg-koba-black shadow-[0_10px_24px_-10px_rgba(0,0,0,.9)]">
          {avatar ? (
            <img src={avatar} alt={`${p.name} avatar`} width={112} height={112} className="block h-full w-full object-cover" />
          ) : (
            <span className="grid h-full w-full place-items-center bg-surface">
              <Image src="/brand/k-icon.png" alt="" width={56} height={56} />
            </span>
          )}
        </span>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <H className="font-display text-[26px] leading-tight font-bold [overflow-wrap:anywhere] text-white title-shadow">{p.name}</H>
          {p.verified ? <img src="/verified.png" alt="Verified" title="Official KOBA" width={24} height={24} className="size-6 shrink-0" /> : null}
          <span className="rounded-full border border-koba-gold/60 px-2.5 py-0.5 font-display text-[11px] font-bold tracking-[0.08em] text-koba-gold uppercase">{KIND_CHIP[p.kind]}</span>
        </div>
        <p className="mt-0.5 font-mono text-sm text-muted">@{p.slug}</p>
        {meta ? <p className="mt-1 text-xs text-soft">{meta}</p> : null}
        {p.kind === "player" && !preview ? (
          <form action={openChatAction} className="mt-3">
            <input type="hidden" name="slug" value={p.slug} />
            <button className="btn-go inline-flex min-h-11 items-center gap-2 px-5">
              <Icon name="chat" size={18} />
              Message
            </button>
          </form>
        ) : null}

        {p.about ? <p className="mx-auto mt-4 max-w-sm text-[15px] leading-relaxed whitespace-pre-line text-soft [overflow-wrap:anywhere]">{p.about}</p> : null}

        <ul className="mt-4 flex flex-wrap justify-center gap-x-3.5 gap-y-2" aria-label="Social links">
          {SOCIALS.map((s) => {
            const url = p.socials[s.key];
            return (
              <li key={s.key}>
                {url && !preview ? (
                  <Link href={url} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={s.label} title={s.label} className="grid size-9 place-items-center transition hover:-translate-y-px hover:opacity-80">
                    <SocialIcon name={s.key} size={24} />
                  </Link>
                ) : (
                  <span title={url ? s.label : `${s.label} not set`} className="grid size-9 place-items-center">
                    <SocialIcon name={s.key} size={24} on={Boolean(url)} />
                    <span className="sr-only">{url ? s.label : `${s.label} not set`}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {p.links.length || autoLinks.length ? (
        <ul className="mt-5 space-y-3" aria-label="Links">
          {p.links.map((l, i) => (
            <li key={`${i}-${l.url}`}>
              {preview ? (
                <span className={BUTTON}>
                  <LinkBody label={l.label} sub={host(l.url)} />
                </span>
              ) : (
                <Link href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" className={BUTTON}>
                  <LinkBody label={l.label} sub={host(l.url)} />
                </Link>
              )}
            </li>
          ))}
          {autoLinks.map((l) => (
            <li key={l.href}>
              {preview ? (
                <span className={BUTTON}>
                  <LinkBody label={l.label} sub={l.sub} icon={l.icon} />
                </span>
              ) : (
                <Link href={l.href} className={BUTTON}>
                  <LinkBody label={l.label} sub={l.sub} icon={l.icon} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {cards.length ? <ProfileCards cards={cards} preview={preview} /> : null}

      {children}

      {preview ? null : (
        <div className="mt-8 flex flex-col items-center gap-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            Powered by <Image src="/brand/k-icon.png" alt="" width={16} height={16} /> <strong className="font-display tracking-[0.12em] text-soft">KOBA</strong>
          </span>
          <Link href={CREATE[p.kind].href} className="inline-flex min-h-11 items-center font-bold text-white underline">
            {CREATE[p.kind].label}
          </Link>
        </div>
      )}
    </div>
  );
}

function LinkBody({ label, sub, icon = "link" }: { label: string; sub?: string; icon?: IconName }) {
  return (
    <>
      <span className="grid size-9 shrink-0 place-items-center text-white">
        <Icon name={icon} size={22} />
      </span>
      <span className="min-w-0 flex-1 text-center">
        <span className="block truncate font-display text-[17px] font-bold text-white">{label}</span>
        {sub ? <span className="block truncate text-xs text-white/65">{sub}</span> : null}
      </span>
      <span className="size-9 shrink-0" aria-hidden />
    </>
  );
}

/** A card stacked under the buttons, for extra sections. */
export function ProfileSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 rounded-[22px] border border-line bg-surface p-4">
      <h2 className="font-display text-lg font-bold text-white">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}
