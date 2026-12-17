"use client";
import { useRef, useState } from "react";
import { type EmbedConfig, type MessageEvent, hasEmoji, renderEmbed, renderInGameText, sampleValues } from "@kobabot/core/message-catalog";
import { Icon } from "./Icon";
import { GamePreview, LengthMeter, StyledTextField } from "./TextStyler";
import { Select } from "@/components/Select";

type Target = "ingame" | "title" | "description" | "footer" | `field-name-${number}` | `field-value-${number}`;

/**
 * One event's two messages: the in-game line (rich text, no emojis) and the Discord embed.
 * Tap a placeholder to put it where the cursor last was.
 */
export function MessageEditor({
  event,
  initial,
  channels,
}: {
  event: MessageEvent;
  initial: { ingameEnabled: boolean; ingameTemplate: string; discordEnabled: boolean; channelId: string | null; embed: EmbedConfig };
  channels: { id: string; name: string }[];
}) {
  const [ingameOn, setIngameOn] = useState(initial.ingameEnabled);
  const [ingame, setIngame] = useState(initial.ingameTemplate);
  const [discordOn, setDiscordOn] = useState(initial.discordEnabled);
  const [channelId, setChannelId] = useState(initial.channelId ?? "");
  const [embed, setEmbed] = useState<EmbedConfig>(initial.embed);
  const [target, setTarget] = useState<Target>("ingame");
  const refs = useRef(new Map<string, HTMLInputElement | HTMLTextAreaElement>());
  const values = sampleValues(event);

  const set = (patch: Partial<EmbedConfig>) => setEmbed((e) => ({ ...e, ...patch }));
  const valueOf = (t: Target): string => {
    if (t === "ingame") return ingame;
    if (t === "title" || t === "description" || t === "footer") return embed[t];
    const [, kind, i] = t.split("-");
    const f = embed.fields[Number(i)];
    return f ? (kind === "name" ? f.name : f.value) : "";
  };
  const write = (t: Target, v: string) => {
    if (t === "ingame") return setIngame(v);
    if (t === "title" || t === "description" || t === "footer") return set({ [t]: v });
    const [, kind, i] = t.split("-");
    setEmbed((e) => ({ ...e, fields: e.fields.map((f, n) => (n === Number(i) ? { ...f, [kind === "name" ? "name" : "value"]: v } : f)) }));
  };
  const insert = (key: string) => {
    const el = refs.current.get(target);
    const cur = valueOf(target);
    const at = el?.selectionStart ?? cur.length;
    const end = el?.selectionEnd ?? at;
    const token = `{${key}}`;
    write(target, cur.slice(0, at) + token + cur.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  const bind = (t: Target) => ({
    ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
      if (el) refs.current.set(t, el);
    },
    onFocus: () => setTarget(t),
  });

  const ingameText = renderInGameText(ingame, values);
  const preview = renderEmbed(embed, values, { flameUrl: "/brand/k-badge.png", wipeMapUrl: "/api/maps/render?seed=11505&size=4500&px=512" });
  const emojiInGame = hasEmoji(ingame);

  return (
    <div className="space-y-4">
      <input type="hidden" name="ingameEnabled" value={ingameOn ? "on" : ""} />
      <input type="hidden" name="ingameTemplate" value={ingame} />
      <input type="hidden" name="discordEnabled" value={discordOn ? "on" : ""} />
      <input type="hidden" name="channelId" value={channelId} />
      <input type="hidden" name="embed" value={JSON.stringify(embed)} />

      <div>
        <p className="stat-label mb-2">Placeholders · tap to insert</p>
        <div className="flex flex-wrap gap-1.5">
          {event.placeholders.map((p) => (
            <button key={p.key} type="button" onClick={() => insert(p.key)} className="min-h-9 rounded-full border border-line bg-[#0d1433] px-3 font-mono text-xs hover:border-white/60">
              {`{${p.key}}`}
            </button>
          ))}
        </div>
      </div>

      {/* In game */}
      <section className="space-y-3 rounded-2xl border border-line bg-[#0d1433]/60 p-3">
        <SwitchRow on={ingameOn} setOn={setIngameOn} icon="chat" title="In-game message" note="Rust Console chat. Colours and gradients work. Emojis don't." />
        {ingameOn ? (
          <>
            <StyledTextField value={ingame} onChange={setIngame} onFocus={() => setTarget("ingame")} textareaRef={(el) => void (el && refs.current.set("ingame", el))} />
            {emojiInGame ? (
              <p className="flex items-center gap-1.5 text-xs text-koba-gold">
                <Icon name="warning" size={14} /> Rust Console chat can&apos;t show emojis. They are removed in game. The preview shows what players will see.
              </p>
            ) : null}
            <p className="stat-label">With sample values</p>
            <GamePreview styled={ingameText} />
            <LengthMeter styled={ingameText} />
          </>
        ) : null}
      </section>

      {/* Discord */}
      <section className="space-y-3 rounded-2xl border border-line bg-[#0d1433]/60 p-3">
        <SwitchRow on={discordOn} setOn={setDiscordOn} icon="announce" title="Discord embed" note="Emojis, colour, title, fields and pictures." />
        {discordOn ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <label className="block text-sm font-semibold">
                Channel
                <Select value={channelId} onChange={(e) => setChannelId(e.target.value)} className="field mt-1.5">
                  <option value="">Pick a channel</option>
                  {channels.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.name}
                    </option>
                  ))}
                </Select>
              </label>
              <div className="grid grid-cols-[auto_1fr] items-end gap-3">
                <label className="block text-sm font-semibold">
                  Colour
                  <input type="color" value={embed.color} onChange={(e) => set({ color: e.target.value.toUpperCase() })} className="mt-1.5 block h-11 w-14 cursor-pointer rounded-xl border border-line bg-transparent" />
                </label>
                <label className="block text-sm font-semibold">
                  Title
                  <input {...bind("title")} value={embed.title} onChange={(e) => set({ title: e.target.value })} maxLength={256} className="field mt-1.5" />
                </label>
              </div>
              <label className="block text-sm font-semibold">
                Description
                <textarea {...bind("description")} value={embed.description} onChange={(e) => set({ description: e.target.value })} rows={3} maxLength={4000} className="field mt-1.5" />
              </label>
              <div className="space-y-2">
                <p className="text-sm font-semibold">Fields</p>
                {embed.fields.map((f, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                    <input {...bind(`field-name-${i}`)} value={f.name} onChange={(e) => write(`field-name-${i}`, e.target.value)} placeholder="Name" aria-label={`Field ${i + 1} name`} className="field" />
                    <input {...bind(`field-value-${i}`)} value={f.value} onChange={(e) => write(`field-value-${i}`, e.target.value)} placeholder="Value" aria-label={`Field ${i + 1} value`} className="field" />
                    <button type="button" onClick={() => set({ fields: embed.fields.filter((_, n) => n !== i) })} className="grid size-11 place-items-center text-muted hover:text-white" aria-label={`Remove field ${i + 1}`}>
                      <Icon name="trash" size={18} />
                    </button>
                  </div>
                ))}
                {embed.fields.length < 6 ? (
                  <button type="button" onClick={() => set({ fields: [...embed.fields, { name: "", value: "", inline: true }] })} className="btn-ghost min-h-10 text-sm">
                    <Icon name="plus" size={16} /> Add field
                  </button>
                ) : null}
              </div>
              <label className="block text-sm font-semibold">
                Thumbnail
                <Select
                  value={["none", "player", "server-map"].includes(embed.thumbnail) ? embed.thumbnail : "url"}
                  onChange={(e) => set({ thumbnail: e.target.value === "url" ? "https://" : e.target.value })}
                  className="field mt-1.5"
                >
                  <option value="none">None</option>
                  <option value="player">KOBA logo</option>
                  <option value="server-map">Server map</option>
                  <option value="url">Picture link</option>
                </Select>
              </label>
              {!["none", "player", "server-map"].includes(embed.thumbnail) ? (
                <input value={embed.thumbnail} onChange={(e) => set({ thumbnail: e.target.value })} placeholder="https://…" aria-label="Thumbnail link" className="field" />
              ) : null}
              {event.feature === "wipes" ? (
                <label className="block text-sm font-semibold">
                  Big picture
                  <Select value={embed.image === "wipe-map" ? "wipe-map" : embed.image ? "url" : "none"} onChange={(e) => set({ image: e.target.value === "url" ? "https://" : e.target.value === "none" ? "" : e.target.value })} className="field mt-1.5">
                    <option value="wipe-map">KOBA map of this wipe</option>
                    <option value="none">None</option>
                    <option value="url">Picture link</option>
                  </Select>
                </label>
              ) : null}
              {event.feature !== "wipes" || (embed.image && embed.image !== "wipe-map") ? (
                <label className="block text-sm font-semibold">
                  Big picture link (optional)
                  <input value={embed.image} onChange={(e) => set({ image: e.target.value })} placeholder="https://…" className="field mt-1.5" />
                </label>
              ) : null}
              <label className="block text-sm font-semibold">
                Footer text (optional)
                <input {...bind("footer")} value={embed.footer} onChange={(e) => set({ footer: e.target.value })} maxLength={150} className="field mt-1.5" />
              </label>
            </div>
            <div>
              <p className="stat-label mb-2">Preview</p>
              <DiscordPreview e={preview} />
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function SwitchRow({ on, setOn, icon, title, note }: { on: boolean; setOn: (v: boolean) => void; icon: "chat" | "announce"; title: string; note: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => setOn(!on)} className="flex w-full items-center gap-3 text-left">
      <Icon name={icon} size={22} active={on} />
      <span className="flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-xs text-muted">{note}</span>
      </span>
      <span className={`switch ${on ? "switch-on" : ""}`} aria-hidden />
    </button>
  );
}

/** Close to how Discord draws an embed, with **bold** shown. */
function DiscordPreview({ e }: { e: ReturnType<typeof renderEmbed> }) {
  const hex = `#${e.color.toString(16).padStart(6, "0")}`;
  return (
    <div className="rounded-lg bg-[#313338] p-3 text-[14px] leading-snug text-[#dbdee1]">
      <div className="flex gap-3 rounded-[4px] border-l-4 bg-[#2b2d31] p-3" style={{ borderColor: hex }}>
        <div className="min-w-0 flex-1 space-y-1.5">
          {e.title ? <p className="font-semibold text-white">{md(e.title)}</p> : null}
          {e.description ? <p className="whitespace-pre-wrap">{md(e.description)}</p> : null}
          {e.fields.length ? (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {e.fields.map((f, i) => (
                <div key={i} className={f.inline ? "" : "col-span-3"}>
                  <p className="text-xs font-semibold text-white">{md(f.name)}</p>
                  <p className="text-sm">{md(f.value)}</p>
                </div>
              ))}
            </div>
          ) : null}
          {e.image?.startsWith("/") ? <img src={e.image} alt="KOBA map of this wipe (sample)" width={512} height={512} className="mt-1 w-full max-w-xs rounded" /> : e.image ? <p className="truncate text-xs text-[#949ba4]">Picture: {e.image}</p> : null}
          <p className="pt-1 text-xs text-[#949ba4]">{e.footer}</p>
        </div>
        {e.thumbnail ? <img src={e.thumbnail} alt="" width={64} height={64} className="size-16 shrink-0 rounded object-cover" /> : null}
      </div>
    </div>
  );
}

function md(s: string) {
  const clean = s.replace(/\\([\\*_~`|>#[\]()])/g, "$1");
  // Bold and [links](url), the two bits of Discord markdown the default messages use.
  return clean.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i} className="text-white">{part.slice(2, -2)}</strong>;
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) return <span key={i} className="text-[#00a8fc]">{link[1]}</span>;
    return <span key={i}>{part}</span>;
  });
}
