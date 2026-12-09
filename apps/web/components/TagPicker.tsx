"use client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { Select } from "@/components/Select";

type Tag = { kind: "user" | "shop" | "clan"; handle: string; label?: string };

/** Up to 4 hashtags, and @tags for users, shops and clans, as chips. */
export function TagPicker({ maxHashtags = 4, maxTags = 10 }: { maxHashtags?: number; maxTags?: number }) {
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [hash, setHash] = useState("");
  const [tags, setTags] = useState<Tag[]>([]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Tag["kind"]>("user");
  const [hits, setHits] = useState<Tag[]>([]);

  useEffect(() => {
    const term = q.replace(/^@/, "").trim();
    if (term.length < 2) return setHits([]);
    const t = setTimeout(() => {
      fetch(`/api/market/tags?q=${encodeURIComponent(term)}`)
        .then((r) => (r.ok ? r.json() : { tags: [] }))
        .then((j: { tags: Tag[] }) => setHits(j.tags))
        .catch(() => setHits([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  const addHash = () => {
    const h = hash.trim().replace(/^#/, "").toLowerCase();
    if (/^[a-z0-9_]{2,24}$/.test(h) && !hashtags.includes(h) && hashtags.length < maxHashtags) setHashtags([...hashtags, h]);
    setHash("");
  };
  const addTag = (t: Tag) => {
    if (tags.length >= maxTags || tags.some((x) => x.kind === t.kind && x.handle === t.handle)) return;
    setTags([...tags, t]);
    setQ("");
    setHits([]);
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name="hashtags" value={hashtags.join(" ")} />
      {tags.map((t) => (
        <input key={`${t.kind}:${t.handle}`} type="hidden" name="tags" value={`${t.kind}:${t.handle}`} />
      ))}
      <div>
        <p className="text-sm font-semibold">
          Hashtags ({hashtags.length}/{maxHashtags})
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {hashtags.map((h) => (
            <button key={h} type="button" onClick={() => setHashtags(hashtags.filter((x) => x !== h))} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-koba-gold px-3 text-sm text-koba-gold" aria-label={`Remove #${h}`}>
              #{h} <Icon name="close" size={12} />
            </button>
          ))}
          {hashtags.length < maxHashtags ? (
            <input
              value={hash}
              onChange={(e) => setHash(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " " || e.key === ",") {
                  e.preventDefault();
                  addHash();
                }
              }}
              onBlur={addHash}
              placeholder="#pvp"
              aria-label="Add a hashtag"
              className="field w-32"
            />
          ) : null}
        </div>
      </div>
      <div>
        <p className="text-sm font-semibold">Tag users, shops or clans</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {tags.map((t) => (
            <button key={`${t.kind}:${t.handle}`} type="button" onClick={() => setTags(tags.filter((x) => x !== t))} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-sm" aria-label={`Remove @${t.handle}`}>
              <Icon name="at" size={14} /> {t.label ?? t.handle} <span className="text-xs text-muted">{t.kind}</span> <Icon name="close" size={12} />
            </button>
          ))}
        </div>
        <div className="relative mt-2 grid grid-cols-[auto_1fr_auto] gap-2">
          <Select value={kind} onChange={(e) => setKind(e.target.value as Tag["kind"])} aria-label="Tag type" className="field w-24">
            <option value="user">User</option>
            <option value="shop">Shop</option>
            <option value="clan">Clan</option>
          </Select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="@name" aria-label="Name to tag" className="field" />
          <button type="button" onClick={() => q.trim().length >= 2 && addTag({ kind, handle: q.trim().replace(/^@/, "").toLowerCase() })} className="btn-ghost">
            Tag
          </button>
          {hits.length ? (
            <ul className="absolute top-full right-0 left-0 z-10 mt-1 rounded-xl border border-line bg-surface-2 p-1">
              {hits.map((h) => (
                <li key={`${h.kind}:${h.handle}`}>
                  <button type="button" onClick={() => addTag(h)} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-white/5">
                    <Icon name={h.kind === "shop" ? "shops" : "users"} size={16} /> {h.label ?? h.handle} <span className="text-xs text-muted">{h.kind}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
