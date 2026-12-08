/**
 * Social links on public pages (players, servers, clans). Browser-safe. Owners paste a link or just a handle;
 * links must point at that platform's own site.
 */
export const SOCIALS = [
  { key: "x", label: "X", base: "https://x.com/", hosts: ["x.com", "twitter.com"], placeholder: "https://x.com/yourname" },
  { key: "kick", label: "Kick", base: "https://kick.com/", hosts: ["kick.com"], placeholder: "https://kick.com/yourname" },
  { key: "twitch", label: "Twitch", base: "https://twitch.tv/", hosts: ["twitch.tv"], placeholder: "https://twitch.tv/yourname" },
  { key: "tiktok", label: "TikTok", base: "https://tiktok.com/@", hosts: ["tiktok.com"], placeholder: "https://tiktok.com/@yourname" },
  { key: "youtube", label: "YouTube", base: "https://youtube.com/@", hosts: ["youtube.com", "youtu.be"], placeholder: "https://youtube.com/@yourname" },
  { key: "instagram", label: "Instagram", base: "https://instagram.com/", hosts: ["instagram.com"], placeholder: "https://instagram.com/yourname" },
  { key: "snapchat", label: "Snapchat", base: "https://snapchat.com/add/", hosts: ["snapchat.com"], placeholder: "https://snapchat.com/add/yourname" },
  { key: "facebook", label: "Facebook", base: "https://facebook.com/", hosts: ["facebook.com", "fb.com"], placeholder: "https://facebook.com/yourpage" },
  { key: "discord", label: "Discord", base: "https://discord.gg/", hosts: ["discord.gg", "discord.com"], placeholder: "https://discord.gg/yourserver" },
  { key: "website", label: "Website", base: "", hosts: [], placeholder: "https://your-site.com" },
] as const;

export type SocialKey = (typeof SOCIALS)[number]["key"];
export type Socials = Partial<Record<SocialKey, string>>;

/** Turns what the owner typed into a full https link on the right site, or throws a plain-words error. */
export function normalizeSocial(key: SocialKey, value: string): string {
  const s = SOCIALS.find((x) => x.key === key)!;
  let raw = value.trim();
  if (!raw) return "";
  if (raw.length > 200) throw new Error(`${s.label} link is too long.`);
  if (!/^https?:\/\//i.test(raw) && !raw.includes("/") && s.base) {
    const handle = raw.replace(/^@/, "");
    if (!/^[\w.-]{1,60}$/.test(handle)) throw new Error(`That ${s.label} name has characters it can't have.`);
    return `${s.base}${handle}`;
  }
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`That ${s.label} link doesn't look right.`);
  }
  if (url.username || url.password) throw new Error(`That ${s.label} link doesn't look right.`);
  url.protocol = "https:";
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  if (s.hosts.length && !s.hosts.some((h) => host === h || host.endsWith(`.${h}`))) throw new Error(`${s.label} links must go to ${s.hosts[0]}.`);
  if (!s.hosts.length && (host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host) || !host.includes("."))) throw new Error("Website links need a real web address.");
  return url.toString();
}

/** Cleans every link; returns the clean set and the first problem, if any. */
export function cleanSocials(input: Record<string, unknown>): { socials: Socials; error: string | null } {
  const socials: Socials = {};
  let error: string | null = null;
  for (const s of SOCIALS) {
    try {
      const v = normalizeSocial(s.key, String(input[s.key] ?? ""));
      if (v) socials[s.key] = v;
    } catch (e) {
      error ??= e instanceof Error ? e.message : String(e);
    }
  }
  return { socials, error };
}
