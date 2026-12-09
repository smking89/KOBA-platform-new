"use client";
import { useMemo, useState, type Ref } from "react";
import { GRADIENT_PRESETS, INGAME_MAX_CHARS, lengthCheck, previewRuns, styleText, visibleText, type TextStyle } from "@kobabot/core/rich-text";
import { Icon } from "./Icon";
import { Select } from "@/components/Select";

/** How the line looks in the game's chat. */
export function GamePreview({ styled }: { styled: string }) {
  const runs = previewRuns(styled);
  return (
    <div className="rounded-xl bg-black/70 px-3 py-2.5 font-sans text-[15px] leading-snug [text-shadow:0_1px_1px_#000]">
      <span className="mr-1.5 font-bold text-[#c8c8c8]">SERVER:</span>
      {runs.length === 0 ? <span className="text-muted">Nothing yet.</span> : null}
      {runs.map((r, i) => (
        <span key={i} style={{ color: r.colour, fontWeight: r.bold ? 700 : 400, fontStyle: r.italic ? "italic" : "normal", fontSize: r.size ? `${Math.min(28, Math.max(10, r.size * 0.8))}px` : undefined }}>
          {r.text}
        </span>
      ))}
    </div>
  );
}

export function LengthMeter({ styled }: { styled: string }) {
  const c = lengthCheck(styled);
  return (
    <p className={`text-xs ${c.over ? "text-koba-gold" : "text-muted"}`}>
      {c.over ? <Icon name="warning" size={14} className="mr-1 inline align-[-2px]" /> : null}
      {c.hint ?? `${c.length} of ${INGAME_MAX_CHARS} characters, counting colour tags.`}
    </p>
  );
}

/** Text in, styled in-game text out: colour stops, bold, italic, size, per letter or per word. */
export function TextStyler({ initial = "Welcome To KOBA", onUse }: { initial?: string; onUse?: (styled: string) => void }) {
  const [text, setText] = useState(initial);
  const [stops, setStops] = useState<string[]>(["#4DFF00", "#FF0000"]);
  const [bold, setBold] = useState(true);
  const [italic, setItalic] = useState(false);
  const [size, setSize] = useState(0);
  const [per, setPer] = useState<TextStyle["per"]>("letter");
  const [copied, setCopied] = useState(false);
  const styled = useMemo(() => styleText(text, { stops, bold, italic, size: size || undefined, per }), [text, stops, bold, italic, size, per]);

  const chip = (on: boolean) => `inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm ${on ? "border-white ring-1 ring-white font-bold text-white" : "border-line text-soft"}`;

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="text-sm font-semibold">Text</span>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} className="field mt-1.5" placeholder="Welcome To KOBA" />
        <span className="mt-1 block text-xs text-muted">Placeholders like {"{PlayerName}"} stay whole and still get filled in.</span>
      </label>

      <div>
        <p className="text-sm font-semibold">Colours</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {GRADIENT_PRESETS.map((p) => (
            <button key={p.name} type="button" onClick={() => setStops(p.stops)} className={chip(p.stops.join() === stops.join())}>
              <span className="h-3 w-8 rounded-full" style={{ background: `linear-gradient(90deg, ${p.stops.join(",")})` }} aria-hidden />
              {p.name}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {stops.map((c, i) => (
            <span key={i} className="inline-flex items-center gap-1 rounded-full border border-line bg-[#0d1433] py-1 pr-1 pl-1">
              <input type="color" value={c} onChange={(e) => setStops(stops.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)))} className="size-8 cursor-pointer rounded-full border-0 bg-transparent" aria-label={`Colour ${i + 1}`} />
              <span className="font-mono text-xs">{c}</span>
              {stops.length > 1 ? (
                <button type="button" onClick={() => setStops(stops.filter((_, j) => j !== i))} className="grid size-8 place-items-center text-muted hover:text-white" aria-label="Remove colour">
                  <Icon name="close" size={14} />
                </button>
              ) : null}
            </span>
          ))}
          {stops.length < 6 ? (
            <button type="button" onClick={() => setStops([...stops, stops[stops.length - 1] ?? "#FFFFFF"])} className={chip(false)}>
              <Icon name="plus" size={16} /> Colour
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setBold(!bold)} className={chip(bold)} aria-pressed={bold}>
          <b>B</b> Bold
        </button>
        <button type="button" onClick={() => setItalic(!italic)} className={chip(italic)} aria-pressed={italic}>
          <i>I</i> Italic
        </button>
        <button type="button" onClick={() => setPer(per === "word" ? "letter" : "word")} className={chip(per === "word")} aria-pressed={per === "word"}>
          Colour by word
        </button>
        <label className={chip(size > 0)}>
          Size
          <Select value={size} onChange={(e) => setSize(Number(e.target.value))} className="bg-transparent text-sm outline-none">
            <option value={0}>Normal</option>
            {[12, 16, 20, 24, 30, 40].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <div className="space-y-2">
        <p className="stat-label">Preview</p>
        <GamePreview styled={styled} />
        <LengthMeter styled={styled} />
      </div>

      <div className="space-y-2">
        <p className="stat-label">Code</p>
        <textarea readOnly value={styled} rows={3} className="field font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
      </div>

      <div className="flex flex-wrap gap-2">
        {onUse ? (
          <button type="button" onClick={() => onUse(styled)} className="btn-go flex-1">
            Use this
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(styled).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          className={onUse ? "btn-ghost flex-1" : "btn-primary flex-1"}
        >
          <Icon name={copied ? "check" : "copy"} size={18} /> {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

/**
 * A message box for anything the bot says in game: type plain or styled text, see it as players
 * will, and open the styler with "Style text".
 */
export function StyledTextField({
  name,
  defaultValue = "",
  placeholder,
  hint,
  value: controlled,
  onChange,
  onFocus,
  textareaRef,
}: {
  name?: string;
  defaultValue?: string;
  placeholder?: string;
  hint?: string;
  value?: string;
  onChange?: (v: string) => void;
  onFocus?: () => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
}) {
  const [own, setOwn] = useState(defaultValue);
  const value = controlled ?? own;
  const setValue = (v: string) => (onChange ? onChange(v) : setOwn(v));
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <textarea ref={textareaRef} name={name} value={value} onChange={(e) => setValue(e.target.value)} onFocus={onFocus} rows={2} maxLength={2000} placeholder={placeholder} className="field font-mono text-sm" />
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      <GamePreview styled={value} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LengthMeter styled={value} />
        <button type="button" onClick={() => setOpen(true)} className="btn-ghost min-h-10 text-sm">
          <Icon name="style" size={18} /> Style text
        </button>
      </div>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 md:items-center" role="dialog" aria-modal="true" aria-label="Style text" onClick={() => setOpen(false)}>
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[22px] border border-line bg-linear-to-b from-[#17224d] to-[#0d1433] p-5 md:rounded-[22px]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Style text</h2>
              <button type="button" onClick={() => setOpen(false)} className="grid size-10 place-items-center text-muted hover:text-white" aria-label="Close">
                <Icon name="close" size={20} />
              </button>
            </div>
            <TextStyler
              initial={visibleText(value) || "Welcome {PlayerName}"}
              onUse={(styled) => {
                setValue(styled);
                setOpen(false);
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
