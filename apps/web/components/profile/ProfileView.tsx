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

/** The two big numbers on the card (the first one gold), like KOBA Score and K/D in the Rivals app. */
export type ProfileStat = { label: string; value: string };
/** The small line under the name, like "LVL 1  EXP 0  NA". */
export type ProfileMeta = { label?: string; value: string }[];

const TITLE = { player: "Profile", server: "Server", clan: "Clan" } as const;
const CREATE = { player: { href: "/me/profile", label: "Make your player page" }, server: { href: "/dashboard", label: "Create your server page" }, clan: { href: "/wiki/public-pages", label: "Make your clan page" } } as const;

export const mediaSrc = (p: Pick<ProfileCard, "id" | "avatarSha" | "bannerSha">, which: "avatar" | "banner") => {
  const sha = which === "avatar" ? p.avatarSha : p.bannerSha;
  return sha ? `/api/profile-media/${p.id}/${which}?v=${sha}` : null;
};

/**
 * A public page laid out like the KOBA Rivals profile: centred title, then one big glowing card with the banner on
 * top, a large round avatar with a gold-to-red ring, the gold name with its chip, a small LVL/EXP-style line, the about
 * line, bare social logos (grey when not set), a gold divider and two big numbers. Stacked cards follow.
 */
export function ProfileView({
  p,
  children,
  fallbackAvatar,
  chip,
  meta = [],
  stats,
  hint,
  preview,
}: {
  p: ProfileCard;
  children?: ReactNode;
  fallbackAvatar?: string | null;
  /** Small pill beside the name, e.g. "Server" or a clan tag. */
  chip?: string;
  meta?: ProfileMeta;
  stats?: [ProfileStat, ProfileStat];
  /** Shown under the numbers, e.g. "Stats show up as you play." */
  hint?: string;
  /** In the editor: nothing is a link, no title or footer. */
  preview?: boolean;
}) {
  const banner = mediaSrc(p, "banner");
  const avatar = mediaSrc(p, "avatar") ?? fallbackAvatar ?? null;
  const H = preview ? "h2" : "h1";
  return (
    <div className="mx-auto w-full max-w-xl min-w-0">
      {preview ? null : <p className="mb-4 text-center font-display text-[28px] leading-none font-bold text-white title-shadow">{TITLE[p.kind]}</p>}

      <section className="relative overflow-hidden rounded-[28px] border-[3px] border-[#ff5a4f] bg-[linear-gradient(180deg,#7a1810,#5a120f_55%,#3d0b10)] pb-6 shadow-[0_0_0_2px_rgba(248,8,1,0.35),0_0_28px_rgba(248,8,1,0.35)]">
        {/* The banner sits across the top. Nothing is painted behind it, so see-through pictures show the card. */}
        {banner ? (
          <img src={banner} alt="" width={1500} height={500} fetchPriority="high" className="block aspect-[3/1] w-full object-cover" />
        ) : (
          <div className="h-6" />
        )}

        <div className="px-5 text-center">
          <div className={`relative mx-auto inline-block rounded-full bg-[conic-gradient(from_200deg,#ffc531,#ff7a00,#f80801,#ff7a00,#ffc531)] p-[5px] shadow-[0_10px_24px_-10px_rgba(0,0,0,.9)] ${banner ? "-mt-12 sm:-mt-16" : ""}`}>
            <span className="block size-[124px] overflow-hidden rounded-full bg-koba-black sm:size-[140px]">
              {avatar ? (
                <img src={avatar} alt={`${p.name} avatar`} width={140} height={140} className="block h-full w-full object-cover" />
              ) : (
                <span className="grid h-full w-full place-items-center">
                  <Image src="/flame.png" alt="" width={64} height={64} />
                </span>
              )}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <H className="font-display text-[30px] leading-tight font-bold [overflow-wrap:anywhere] text-koba-gold title-shadow">{p.name}</H>
            {chip ? <span className="rounded-full bg-koba-black/70 px-3 py-1 font-display text-sm font-bold text-koba-gold">{chip}</span> : null}
          </div>

          {meta.length ? (
            <p className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[15px] text-[#c9b9c4]">
              {meta.map((m, i) => (
                <span key={i}>
                  {m.label ? `${m.label} ` : ""}
                  <b className="font-bold text-white tabular-nums">{m.value}</b>
                </span>
              ))}
            </p>
          ) : null}

          {p.about ? <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed whitespace-pre-line text-white/90 [overflow-wrap:anywhere]">{p.about}</p> : null}

          <ul className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-3" aria-label="Social links">
            {SOCIALS.map((s) => {
              const url = p.socials[s.key];
              return (
                <li key={s.key}>
                  {url && !preview ? (
                    <Link href={url} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={s.label} title={s.label} className="grid size-9 place-items-center transition hover:-translate-y-px hover:opacity-80">
                      <SocialIcon name={s.key} size={26} />
                    </Link>
                  ) : (
                    <span title={url ? s.label : `${s.label} not set`} className="grid size-9 place-items-center">
                      <SocialIcon name={s.key} size={26} on={Boolean(url)} />
                      <span className="sr-only">{url ? s.label : `${s.label} not set`}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          {stats ? (
            <>
              <div className="mx-2 mt-5 h-[3px] rounded-full bg-[#a06a1c]" />
              <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center">
                {stats.map((s, i) => (
                  <div key={s.label} className={`row-start-1 text-center ${i === 1 ? "col-start-3" : "col-start-1"}`}>
                    <p className="font-display text-[15px] font-bold tracking-[0.12em] text-[#d8c6cf] uppercase">{s.label}</p>
                    <p className={`mt-1 font-display text-[44px] leading-none font-bold tabular-nums title-shadow ${i === 0 ? "text-koba-gold" : "text-white"}`}>{s.value}</p>
                  </div>
                ))}
                <span className="col-start-2 row-start-1 h-16 w-px bg-white/15" aria-hidden />
              </div>
            </>
          ) : null}
          {hint ? <p className="mt-5 text-[15px] text-[#c9b9c4]">{hint}</p> : null}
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

/** A stacked card under the main one, like the streak card in Rivals: gold-outlined blue panel. */
export function ProfileSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mt-4 rounded-[28px] border-[3px] border-koba-gold bg-[linear-gradient(180deg,#1d3a9a,#16286e)] p-5">
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-display text-[26px] leading-tight font-bold text-white title-shadow">{title}</h2>
        {note ? <p className="text-right text-xs text-white/70">{note}</p> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}
