import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import type { Badge } from "@kobabot/core/badges";
import { SOCIALS, type ProfileLink, type Socials } from "@kobabot/core/socials";
import { Icon, type IconName } from "../Icon";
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
  links: ProfileLink[];
  /** Discord user id, guild id or clan id. */
  ownerKey?: string;
};

/** A button KOBA adds itself (e.g. a game server's live map), shown after the owner's own buttons. */
export type AutoLink = { label: string; sub?: string; href: string; icon?: IconName };
/** Small numbers under the name; the first is gold (KOBA Score for players). */
export type ProfileStat = { label: string; value: string };
export type ProfileExtrasView = { meta?: string; stats?: ProfileStat[]; xpBar?: { pct: number; text: string }; badges?: Badge[]; badgeHint?: string; autoLinks?: AutoLink[] };

const KIND_CHIP = { player: "Player", server: "Server", clan: "Clan" } as const;
const CREATE = { player: { href: "/me/profile", label: "Make your own page" }, server: { href: "/dashboard", label: "Make your server's page" }, clan: { href: "/wiki/public-pages", label: "Make your clan's page" } } as const;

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
 * A public page, Linktree style: one narrow centred column with the banner, a round avatar, name and chip, @handle,
 * KOBA Score, level and XP, earned badges, bio, bare social logos (grey when not set), then full-width link buttons in
 * the owner's order. Extra sections stack below as cards. The same for players, servers and clans.
 */
export function ProfileView({ p, children, fallbackAvatar, meta, stats, xpBar, badges, badgeHint, autoLinks = [], preview }: { p: ProfileCard; children?: ReactNode; fallbackAvatar?: string | null; preview?: boolean } & ProfileExtrasView) {
  const banner = mediaSrc(p, "banner");
  const avatar = mediaSrc(p, "avatar") ?? fallbackAvatar ?? null;
  const H = preview ? "h2" : "h1";
  return (
    <div className="mx-auto w-full max-w-md min-w-0">
      {/* No colour is painted behind an uploaded banner, so see-through pictures stay see-through. */}
      {banner ? (
        <img src={banner} alt="" width={1500} height={500} fetchPriority="high" className="block aspect-[3/1] w-full rounded-[22px] object-cover" />
      ) : (
        <div className="aspect-[3/1] w-full rounded-[22px] bg-[linear-gradient(135deg,#f80801,#7a1060_55%,#17224d)]" />
      )}

      <div className="-mt-14 text-center">
        <span className="mx-auto block size-28 overflow-hidden rounded-full border-4 border-koba-black bg-koba-black shadow-[0_10px_24px_-10px_rgba(0,0,0,.9)]">
          {avatar ? (
            <img src={avatar} alt={`${p.name} avatar`} width={112} height={112} className="block h-full w-full object-cover" />
          ) : (
            <span className="grid h-full w-full place-items-center bg-surface">
              <Image src="/flame.png" alt="" width={56} height={56} />
            </span>
          )}
        </span>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <H className="font-display text-[26px] leading-tight font-bold [overflow-wrap:anywhere] text-white title-shadow">{p.name}</H>
          <span className="rounded-full border border-koba-gold/60 px-2.5 py-0.5 font-display text-[11px] font-bold tracking-[0.08em] text-koba-gold uppercase">{KIND_CHIP[p.kind]}</span>
        </div>
        <p className="mt-0.5 font-mono text-sm text-muted">@{p.slug}</p>
        {meta ? <p className="mt-1 text-xs text-soft">{meta}</p> : null}

        {stats?.length ? (
          <dl className="mt-4 grid auto-cols-fr grid-flow-col divide-x divide-line rounded-2xl border border-line bg-surface py-3">
            {stats.map((s, i) => (
              <div key={s.label} className="min-w-0 px-2">
                <dt className="truncate font-display text-[10.5px] font-bold tracking-[0.1em] text-muted uppercase">{s.label}</dt>
                <dd className={`mt-0.5 truncate font-display text-[24px] leading-none font-bold tabular-nums title-shadow ${i === 0 ? "text-koba-gold" : "text-white"}`}>{s.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {xpBar ? (
          <div className="mt-2.5 px-1">
            <div className="h-2.5 overflow-hidden rounded-full bg-koba-black ring-1 ring-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(xpBar.pct * 100)} aria-label="XP to next level">
              <div className="h-full rounded-full bg-[linear-gradient(90deg,#ffc531,#ff7a00)]" style={{ width: `${Math.max(2, xpBar.pct * 100)}%` }} />
            </div>
            <p className="mt-1 text-right text-[11px] text-muted">{xpBar.text}</p>
          </div>
        ) : null}

        {badges ? (
          <div className="mt-3">
            <p className="font-display text-[10.5px] font-bold tracking-[0.1em] text-muted uppercase">Badges earned{badges.length ? ` · ${badges.length}` : ""}</p>
            {badges.length ? (
              <ul className="mt-2 flex flex-wrap justify-center gap-1.5" aria-label="Badges earned">
                {badges.map((b) => (
                  <li key={b.id} title={b.label}>
                    <img src={`/ranks/free/${b.art}.svg`} alt={b.label} width={40} height={40} loading="lazy" className="size-10" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-soft">{badgeHint ?? "No badges yet."}</p>
            )}
          </div>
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

      {children}

      {preview ? null : (
        <div className="mt-8 flex flex-col items-center gap-1 text-xs text-muted">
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
