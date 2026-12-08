import Link from "next/link";
import { SOCIALS, type Socials } from "@kobabot/core/socials";
import { SocialIcon } from "../SocialIcon";

export type ProfileCard = {
  id: string;
  kind: "player" | "server" | "clan";
  name: string;
  about: string;
  avatarSha: string | null;
  bannerSha: string | null;
  socials: Socials;
  /** Discord user id, guild id or clan id. */
  ownerKey?: string;
};

const KIND_LABEL = { player: "Player", server: "Server", clan: "Clan" } as const;

export const mediaSrc = (p: Pick<ProfileCard, "id" | "avatarSha" | "bannerSha">, which: "avatar" | "banner") => {
  const sha = which === "avatar" ? p.avatarSha : p.bannerSha;
  return sha ? `/api/profile-media/${p.id}/${which}?v=${sha}` : null;
};

/** The top of a public page: banner, avatar, name, about and social logos. Same for players, servers and clans. */
export function ProfileView({ p, children, fallbackAvatar }: { p: ProfileCard; children?: React.ReactNode; fallbackAvatar?: string | null }) {
  const banner = mediaSrc(p, "banner");
  const avatar = mediaSrc(p, "avatar") ?? fallbackAvatar ?? null;
  const links = SOCIALS.filter((s) => p.socials[s.key]);
  const round = p.kind === "player";
  return (
    <article className="space-y-4">
      <div className="card overflow-hidden p-0">
        <div className="aspect-[3/1] w-full bg-[linear-gradient(135deg,#17224d,#050d22_60%,#3a0a2a)]">
          {banner ? <img src={banner} alt="" width={1500} height={500} fetchPriority="high" className="block h-full w-full object-cover" /> : null}
        </div>
        <div className="flex items-end gap-3 px-4 pb-4">
          <div className={`-mt-10 size-24 shrink-0 overflow-hidden border-4 border-koba-black bg-surface-2 sm:-mt-14 sm:size-32 ${round ? "rounded-full" : "rounded-2xl"}`}>
            {avatar ? (
              <img src={avatar} alt={`${p.name} avatar`} width={128} height={128} className="block h-full w-full object-cover" />
            ) : (
              <span className="grid h-full w-full place-items-center font-display text-3xl font-bold text-white">{p.name.slice(0, 1).toUpperCase()}</span>
            )}
          </div>
          <div className="min-w-0 flex-1 pt-2">
            <p className="font-display text-[11px] font-bold tracking-[0.12em] text-koba-gold uppercase">{KIND_LABEL[p.kind]}</p>
            <h1 className="truncate font-display text-2xl font-bold text-white sm:text-3xl">{p.name}</h1>
          </div>
        </div>
        {p.about ? <p className="px-4 pb-4 text-sm whitespace-pre-line text-soft">{p.about}</p> : null}
        {links.length ? (
          <ul className="flex flex-wrap gap-2 px-4 pb-4" aria-label="Links">
            {links.map((s) => (
              <li key={s.key}>
                <Link href={p.socials[s.key]!} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={s.label} title={s.label} className="grid size-11 place-items-center rounded-full border border-line bg-koba-black hover:border-white/40">
                  <SocialIcon name={s.key} />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {children}
    </article>
  );
}
