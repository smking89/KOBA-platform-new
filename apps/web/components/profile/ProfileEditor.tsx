import Link from "next/link";
import { MAX_LINKS, MEDIA_HINT, PROFILE_PATH, SOCIALS, profileLinks, type PublicProfile, type Socials } from "@kobabot/core";
import { removeProfileMediaAction, saveProfileAction, uploadProfileMediaAction } from "@/lib/profile-actions";
import { Icon } from "../Icon";
import { SocialIcon } from "../SocialIcon";
import { ProfileView, mediaSrc } from "./ProfileView";
import type { ProfileExtras } from "./profile-page";

const fileClass = "field text-xs file:mr-2 file:rounded-md file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-white";

/**
 * Edit a public page, laid out like the old koba.games editor: the live preview first (beside the form on wide
 * screens), then the pictures with thumbnails, then words, address and social links.
 */
export function ProfileEditor({ p, kind, ownerKey, saved, error, fallbackAvatar, extras }: { p: PublicProfile; kind: "player" | "server" | "clan"; ownerKey: string; saved?: string; error?: string; fallbackAvatar?: string | null; extras: ProfileExtras }) {
  const socials = (p.socials ?? {}) as Socials;
  const url = `${PROFILE_PATH[kind]}${p.slug}`;
  const links = profileLinks(p);
  const card = { id: p.id, kind, slug: p.slug, name: p.name, about: p.about, avatarSha: p.avatarSha, bannerSha: p.bannerSha, socials, links };
  const rows = links.length < MAX_LINKS ? [...links, { label: "", url: "" }] : links;
  const avatar = mediaSrc(card, "avatar") ?? fallbackAvatar ?? null;
  const banner = mediaSrc(card, "banner");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.92fr)]">
      <aside className="min-w-0 lg:sticky lg:top-20 lg:order-2">
        <p className="mb-2 font-display text-[10px] font-bold tracking-[0.1em] text-muted uppercase">Preview</p>
        <ProfileView p={card} fallbackAvatar={fallbackAvatar} preview {...extras} />
      </aside>

      <div className="min-w-0 space-y-3.5 lg:order-1">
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
        <p className="card flex items-center gap-2 text-sm">
          <Icon name="link" size={18} />
          {p.published ? (
            <Link href={url} className="truncate font-mono font-bold text-white underline">
              koba.games{url}
            </Link>
          ) : (
            <span className="text-muted">Your page is hidden.</span>
          )}
        </p>

        {(["avatar", "banner"] as const).map((which) => {
          const src = which === "avatar" ? avatar : banner;
          return (
            <section key={which} className="card space-y-3">
              <div className="flex items-center gap-3">
                <span className={`shrink-0 overflow-hidden border border-line ${which === "avatar" ? "size-16 rounded-full bg-koba-black" : `h-12 w-36 rounded-lg ${src ? "" : "bg-koba-black"}`}`}>
                  {src ? <img src={src} alt="" className="block h-full w-full object-cover" /> : null}
                </span>
                <div className="min-w-0">
                  <h2 className="font-bold">{which === "avatar" ? "Avatar" : "Banner"}</h2>
                  <p className="text-xs text-muted">{MEDIA_HINT[which]}</p>
                </div>
              </div>
              <form action={uploadProfileMediaAction.bind(null, kind, ownerKey, which)} className="flex flex-col gap-2 sm:flex-row">
                <input name="file" type="file" accept="image/jpeg,image/png,image/gif,image/webp" required aria-label={`${which} picture`} className={`${fileClass} min-w-0 sm:flex-1`} />
                <button className="btn-primary shrink-0">
                  <Icon name="upload" size={18} /> Upload
                </button>
              </form>
              {mediaSrc(card, which) ? (
                <form action={removeProfileMediaAction.bind(null, kind, ownerKey, which)}>
                  <button className="text-xs text-muted underline">Remove {which}</button>
                </form>
              ) : null}
            </section>
          );
        })}
        <p className="px-1 text-xs text-muted">Every picture is virus-scanned and redrawn before it shows. See-through PNG and GIF pictures stay see-through.</p>

        <form action={saveProfileAction.bind(null, kind, ownerKey)} className="card space-y-3">
          <h2 className="font-bold">About</h2>
          <label className="block text-sm">
            Name
            <input name="name" defaultValue={p.name} minLength={2} maxLength={60} required className="field mt-1" />
          </label>
          <label className="block text-sm">
            Page address
            <span className="mt-1 flex items-stretch">
              <span className="inline-flex items-center rounded-l-xl border border-r-0 border-line bg-koba-black px-2.5 font-mono text-xs text-muted">koba.games{PROFILE_PATH[kind]}</span>
              <input name="slug" defaultValue={p.slug} pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" required className="field min-w-0 flex-1 rounded-l-none" />
            </span>
          </label>
          <label className="block text-sm">
            About
            <textarea name="about" defaultValue={p.about} maxLength={600} rows={4} placeholder="Tell people what your community is about." className="field mt-1" />
          </label>
          <h2 className="pt-2 font-bold">Link buttons</h2>
          <p className="text-xs text-muted">Big buttons under your logos, like Linktree: your shop, Discord, store, videos. Up to {MAX_LINKS}. Fill the empty row and save to add one.</p>
          <input type="hidden" name="link_count" value={rows.length} />
          <ol className="space-y-2">
            {rows.map((l, i) => (
              <li key={i} className="space-y-1.5 rounded-xl border border-line bg-koba-black/40 p-2">
                <div className="flex items-center gap-2">
                  <input name={`link_label_${i}`} defaultValue={l.label} placeholder={i < links.length ? "Button name" : "New button name, e.g. Shop"} maxLength={40} aria-label={`Button ${i + 1} name`} className="field min-w-0 flex-1" />
                  {i < links.length ? (
                    <span className="flex shrink-0 gap-1">
                      <button name="op" value={`up:${i}`} disabled={i === 0} aria-label={`Move button ${i + 1} up`} className="grid size-11 place-items-center rounded-lg border border-line text-white disabled:opacity-30">
                        <Icon name="up" size={18} />
                      </button>
                      <button name="op" value={`down:${i}`} disabled={i === links.length - 1} aria-label={`Move button ${i + 1} down`} className="grid size-11 place-items-center rounded-lg border border-line text-white disabled:opacity-30">
                        <Icon name="down" size={18} />
                      </button>
                      <button name="op" value={`remove:${i}`} aria-label={`Remove button ${i + 1}`} className="grid size-11 place-items-center rounded-lg border border-line text-white">
                        <Icon name="trash" size={18} />
                      </button>
                    </span>
                  ) : null}
                </div>
                <input name={`link_url_${i}`} defaultValue={l.url} placeholder="https://your-link.com" maxLength={300} aria-label={`Button ${i + 1} link`} className="field" />
              </li>
            ))}
          </ol>
          <h2 className="pt-2 font-bold">Social links</h2>
          <p className="text-xs text-muted">Paste your link or just your name. Logos stay grey until a link is set.</p>
          <div className="space-y-1.5">
            {SOCIALS.map((s) => (
              <label key={s.key} className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-2 text-sm">
                <span className="grid size-11 place-items-center">
                  <SocialIcon name={s.key} size={28} on={Boolean(socials[s.key])} />
                </span>
                <span className="sr-only">{s.label}</span>
                <input name={`social_${s.key}`} defaultValue={socials[s.key] ?? ""} placeholder={s.placeholder} maxLength={200} className="field min-w-0" />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 pt-1 text-sm">
            <input type="checkbox" name="published" defaultChecked={p.published} className="size-5 accent-white" /> Show my page to everyone
          </label>
          <button className="btn-go w-full">Save</button>
        </form>
      </div>
    </div>
  );
}
