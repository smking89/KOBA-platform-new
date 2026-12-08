import Link from "next/link";
import { MEDIA_HINT, PROFILE_PATH, SOCIALS, type PublicProfile, type Socials } from "@kobabot/core";
import { removeProfileMediaAction, saveProfileAction, uploadProfileMediaAction } from "@/lib/profile-actions";
import { Icon } from "../Icon";
import { SocialIcon } from "../SocialIcon";
import { ProfileView, mediaSrc } from "./ProfileView";

const fileClass = "field text-xs file:mr-2 file:rounded-md file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-white";

/** Edit a public page: pictures, words, address and social links, with the live page shown above. */
export function ProfileEditor({ p, kind, ownerKey, saved, error, fallbackAvatar }: { p: PublicProfile; kind: "player" | "server"; ownerKey: string; saved?: string; error?: string; fallbackAvatar?: string | null }) {
  const socials = (p.socials ?? {}) as Socials;
  const url = `${PROFILE_PATH[kind]}${p.slug}`;
  const card = { id: p.id, kind, name: p.name, about: p.about, avatarSha: p.avatarSha, bannerSha: p.bannerSha, socials };
  return (
    <div className="space-y-4">
      {saved ? (
        <p className="card flex items-center gap-2 text-sm">
          <Icon name="check" size={18} /> {saved.endsWith("-removed") ? "Picture removed." : "Saved."}
        </p>
      ) : null}
      {error ? (
        <p className="card flex items-center gap-2 border-koba-red text-sm" role="alert">
          <Icon name="warning" size={18} /> {error}
        </p>
      ) : null}
      <ProfileView p={card} fallbackAvatar={fallbackAvatar} />
      <p className="text-sm text-soft">
        Your page: {p.published ? <Link href={url} className="font-bold text-white underline">koba.games{url}</Link> : <span className="text-muted">hidden</span>}
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        {(["avatar", "banner"] as const).map((which) => (
          <section key={which} className="card space-y-2">
            <h2 className="font-bold">{which === "avatar" ? "Avatar" : "Banner"}</h2>
            <form action={uploadProfileMediaAction.bind(null, kind, ownerKey, which)} className="space-y-2">
              <input name="file" type="file" accept="image/jpeg,image/png,image/gif,image/webp" required aria-label={`${which} picture`} className={fileClass} />
              <p className="text-xs text-muted">{MEDIA_HINT[which]} Every upload is virus-scanned.</p>
              <button className="btn-primary w-full">
                <Icon name="upload" size={18} /> Upload {which}
              </button>
            </form>
            {mediaSrc(card, which) ? (
              <form action={removeProfileMediaAction.bind(null, kind, ownerKey, which)}>
                <button className="btn-ghost w-full">Remove {which}</button>
              </form>
            ) : null}
          </section>
        ))}
      </div>

      <form action={saveProfileAction.bind(null, kind, ownerKey)} className="card space-y-3">
        <h2 className="font-bold">About</h2>
        <label className="block text-sm">
          Name
          <input name="name" defaultValue={p.name} minLength={2} maxLength={60} required className="field mt-1" />
        </label>
        <label className="block text-sm">
          Page address
          <span className="mt-1 flex items-center gap-1">
            <span className="text-muted">koba.games{PROFILE_PATH[kind]}</span>
            <input name="slug" defaultValue={p.slug} pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" required className="field min-w-0 flex-1" />
          </span>
        </label>
        <label className="block text-sm">
          About
          <textarea name="about" defaultValue={p.about} maxLength={600} rows={4} className="field mt-1" />
        </label>
        <h2 className="pt-2 font-bold">Social links</h2>
        <p className="text-xs text-muted">Paste a link or just your name. Logos turn on when a link is set.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {SOCIALS.map((s) => (
            <label key={s.key} className="flex items-center gap-2 text-sm">
              <span className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-koba-black">
                <SocialIcon name={s.key} on={Boolean(socials[s.key])} />
              </span>
              <span className="sr-only">{s.label}</span>
              <input name={`social_${s.key}`} defaultValue={socials[s.key] ?? ""} placeholder={`${s.label}: ${s.placeholder}`} maxLength={200} className="field min-w-0 flex-1" />
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2 pt-1 text-sm">
          <input type="checkbox" name="published" defaultChecked={p.published} className="size-5 accent-white" /> Show my page to everyone
        </label>
        <button className="btn-go w-full">Save</button>
      </form>
    </div>
  );
}
