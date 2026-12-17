"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_QR_DESIGN,
  QR_EYE_DOTS,
  QR_EYE_FRAMES,
  QR_FRAMES,
  QR_KINDS,
  QR_PATTERNS,
  QR_SWATCHES,
  QrInputError,
  type QrDesign,
  type QrKind,
  cleanQrContent,
  qrDesignWarnings,
  qrStaticPayload,
  qrTarget,
  renderQrSvg,
} from "@kobabot/core/qr-design";
import { Icon } from "@/components/Icon";
import { PendingButton } from "@/components/PendingButton";
import { downloadQrPng, downloadQrSvg, svgDataUrl, useKobaLogo } from "./qr-download";

const SAMPLE = "https://beta.koba.games/q/koba23";
const PATTERN_NAMES: Record<(typeof QR_PATTERNS)[number], string> = { square: "Squares", dots: "Dots", rounded: "Rounded", diamond: "Diamonds", bars: "Bars" };
const SHAPE_NAMES: Record<string, string> = { square: "Square", rounded: "Rounded", circle: "Circle" };
const FRAME_NAMES: Record<(typeof QR_FRAMES)[number], string> = { none: "No frame", "scan-bottom": "Label below", "scan-top": "Label above", badge: "Outline" };
const LOGO_NAMES = { none: "None", koba: "KOBA K", text: "Word", image: "Your picture" } as const;

export type QrStudioEditing = { id: string; slug: string; name: string; kind: QrKind; content: Record<string, string>; design: QrDesign; logoImage: string | null };

/**
 * KOBA QR Studio: 1 pick a type, 2 add the content, 3 design it. "free" is the public tool (plain codes,
 * download only). "guild" adds tracked codes saved through `saveAction`.
 */
export function QrStudio({ mode, shortBase, editing, saveAction }: { mode: "free" | "guild"; shortBase?: string; editing?: QrStudioEditing; saveAction?: (fd: FormData) => void | Promise<void> }) {
  const kinds = mode === "free" ? QR_KINDS.filter((k) => !k.tracked || k.id === "url") : QR_KINDS;
  const [step, setStep] = useState(editing ? 2 : 1);
  const [kind, setKind] = useState<QrKind>(editing?.kind ?? "url");
  const [tracked, setTracked] = useState(editing ? true : mode === "guild");
  const [name, setName] = useState(editing?.name ?? "");
  const [content, setContent] = useState<Record<string, string>>(editing?.content ?? {});
  const [design, setDesign] = useState<QrDesign>(editing?.design ?? DEFAULT_QR_DESIGN);
  const [picture, setPicture] = useState<string | null>(editing?.logoImage ?? null);
  const fileRef = useRef<HTMLInputElement>(null);
  const kobaLogo = useKobaLogo();
  const def = QR_KINDS.find((k) => k.id === kind)!;
  const isTracked = mode === "guild" && def.tracked && tracked;
  const set = (patch: Partial<QrDesign>) => setDesign((d) => ({ ...d, ...patch }));
  const logoHref = design.logo === "koba" ? kobaLogo : design.logo === "image" ? picture : null;

  /** What the code holds right now, or why it can't be drawn yet. */
  const { payload, problem } = useMemo(() => {
    try {
      const clean = cleanQrContent(kind, content);
      if (isTracked) {
        qrTarget(kind, clean);
        return { payload: editing ? `${shortBase}${editing.slug}` : `${shortBase ?? "https://beta.koba.games/q/"}xxxxxx`, problem: null };
      }
      return { payload: qrStaticPayload(kind, clean), problem: null };
    } catch (e) {
      return { payload: null, problem: e instanceof QrInputError ? e.message : "Check the fields." };
    }
  }, [kind, content, isTracked, editing, shortBase]);

  const svg = useMemo(() => {
    try {
      return renderQrSvg(payload ?? SAMPLE, design, { logoHref });
    } catch {
      return null;
    }
  }, [payload, design, logoHref]);
  const warnings = qrDesignWarnings(design);
  const fileName = (name || def.title).replace(/[^\w-]+/g, "-").toLowerCase() || "koba-qr";

  function choosePicture(file: File | undefined) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert("That picture is too big (2 MB max).");
      return;
    }
    const r = new FileReader();
    r.onload = () => {
      setPicture(String(r.result));
      set({ logo: "image" });
    };
    r.readAsDataURL(file);
  }

  const body = (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-4">
        <ol className="flex items-center gap-2 text-sm" aria-label="Steps">
          {["Type", "Content", "Design"].map((t, i) => (
            <li key={t} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => (i + 1 < step || (i + 1 === 3 && payload) || i + 1 === 2) && !(editing && i === 0) && setStep(i + 1)}
                className={`grid size-8 place-items-center rounded-full font-display font-bold ${step === i + 1 ? "bg-white text-koba-black" : step > i + 1 ? "bg-koba-green text-koba-black" : "bg-[#141d40] text-soft"}`}
                aria-current={step === i + 1 ? "step" : undefined}
              >
                {step > i + 1 ? <Icon name="check" size={16} /> : i + 1}
              </button>
              <span className={step === i + 1 ? "font-semibold" : "text-soft"}>{t}</span>
              {i < 2 ? <span className="mx-1 h-px w-6 bg-line" /> : null}
            </li>
          ))}
        </ol>

        {step === 1 ? (
          <section className="space-y-3">
            {mode === "guild" ? (
              <div className="card space-y-2">
                <p className="flex items-center gap-2 font-semibold">
                  Tracked <span className="rounded-full bg-koba-green px-2 py-0.5 text-xs font-bold text-koba-black">SCAN COUNTS</span>
                </p>
                <p className="text-sm text-soft">Goes through your KOBA short link, so you can change where it points later without a new code. Short enough for the in-game QR too.</p>
              </div>
            ) : null}
            <ul className="grid gap-2 sm:grid-cols-2">
              {kinds.map((k) => {
                const t = mode === "guild" && k.tracked;
                return (
                  <li key={k.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setKind(k.id);
                        setTracked(t);
                        setContent({});
                        setStep(2);
                      }}
                      className="card flex h-full w-full items-start gap-3 text-left hover:border-white/50"
                    >
                      <Icon name={t ? "pulse" : "link"} size={24} className="mt-0.5 shrink-0" />
                      <span>
                        <span className="block font-display text-lg font-bold">
                          {k.title} {t ? <span className="ml-1 rounded-full bg-koba-green px-2 py-0.5 align-middle text-[10px] font-bold text-koba-black">TRACKED</span> : null}
                        </span>
                        <span className="text-sm text-soft">{k.text}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {mode === "free" ? (
              <p className="card text-sm text-soft">
                <Icon name="pulse" size={16} className="mr-1 inline" /> Want scan counts, Discord invites, coupons and codes you can change after printing? They're in your server's dashboard under QR codes.
              </p>
            ) : null}
          </section>
        ) : null}

        {step === 2 ? (
          <section className="card space-y-3">
            <h2 className="font-display text-lg font-bold title-shadow">{def.title}</h2>
            {mode === "guild" && isTracked ? (
              <label className="block text-sm">
                <span className="font-semibold">Name</span>
                <span className="block text-xs text-muted">Only you see it, in your list of codes.</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="VIP poster" className="field mt-1" />
              </label>
            ) : null}
            {def.fields.map((f) => (
              <label key={f.id} className="block text-sm">
                <span className="font-semibold">{f.label}</span>
                {f.multiline ? (
                  <textarea value={content[f.id] ?? ""} onChange={(e) => setContent((c) => ({ ...c, [f.id]: e.target.value }))} maxLength={f.max} rows={3} placeholder={f.placeholder} className="field mt-1" />
                ) : (
                  <input value={content[f.id] ?? ""} onChange={(e) => setContent((c) => ({ ...c, [f.id]: e.target.value }))} maxLength={f.max} placeholder={f.placeholder} type={f.secret ? "password" : "text"} autoComplete="off" className="field mt-1" />
                )}
              </label>
            ))}
            {problem && Object.keys(content).length ? <p className="text-sm text-koba-gold">{problem}</p> : null}
            {isTracked && editing ? <p className="text-xs text-muted">The printed code keeps working: it always opens {shortBase}{editing.slug}.</p> : null}
            <div className="flex gap-2">
              {!editing ? (
                <button type="button" onClick={() => setStep(1)} className="btn-ghost">
                  Back
                </button>
              ) : null}
              <button type="button" onClick={() => setStep(3)} disabled={!payload || (isTracked && !name.trim())} className="btn-go">
                Next: design
              </button>
            </div>
          </section>
        ) : null}

        {step === 3 ? (
          <section className="space-y-3">
            <p className="card flex items-start gap-2 text-sm">
              <Icon name="games" size={18} className="mt-0.5 shrink-0 text-koba-gold" />
              <span>
                <b>This design is for the picture you download or print.</b> In game, Rust chat can only show plain squares in one colour, so KOBA always sends the code that way: dots, rounded shapes, colours, logo and frame don't go in game.
              </span>
            </p>
            <div className="card space-y-3">
              <h2 className="font-display text-lg font-bold title-shadow">Colours</h2>
              <div className="flex flex-wrap gap-2">
                {QR_SWATCHES.map((s) => (
                  <button
                    key={s.fg + s.bg}
                    type="button"
                    onClick={() => set({ fg: s.fg, bg: s.bg, eyeFrameColor: s.fg, eyeDotColor: s.fg, frameColor: s.fg })}
                    className={`grid size-12 place-items-center rounded-xl border-2 ${design.fg === s.fg && design.bg === s.bg ? "border-white" : "border-transparent"}`}
                    style={{ background: s.bg }}
                    aria-label={`Colours ${s.fg} on ${s.bg}`}
                  >
                    <span className="size-5 rounded" style={{ background: s.fg }} />
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <ColourField label="Dots" value={design.fg} onChange={(fg) => set({ fg })} />
                <ColourField label="Background" value={design.bg} onChange={(bg) => set({ bg })} />
              </div>
              <button type="button" className="btn-ghost min-h-10 text-sm" onClick={() => set({ fg: design.bg, bg: design.fg })}>
                <Icon name="shuffle" size={16} /> Swap
              </button>
            </div>

            <div className="card space-y-3">
              <h2 className="font-display text-lg font-bold title-shadow">Pattern</h2>
              <Choices options={QR_PATTERNS} value={design.pattern} label={(p) => PATTERN_NAMES[p]} preview={(p) => ({ ...design, pattern: p, logo: "none", frame: "none" })} onPick={(pattern) => set({ pattern })} />
            </div>

            <div className="card space-y-3">
              <h2 className="font-display text-lg font-bold title-shadow">Corners</h2>
              <p className="text-sm font-semibold">Outer square</p>
              <Choices options={QR_EYE_FRAMES} value={design.eyeFrame} label={(p) => SHAPE_NAMES[p]!} preview={(p) => ({ ...design, eyeFrame: p, logo: "none", frame: "none" })} onPick={(eyeFrame) => set({ eyeFrame })} />
              <p className="text-sm font-semibold">Inner dot</p>
              <Choices options={QR_EYE_DOTS} value={design.eyeDot} label={(p) => SHAPE_NAMES[p]!} preview={(p) => ({ ...design, eyeDot: p, logo: "none", frame: "none" })} onPick={(eyeDot) => set({ eyeDot })} />
              <div className="grid grid-cols-2 gap-3">
                <ColourField label="Outer colour" value={design.eyeFrameColor} onChange={(eyeFrameColor) => set({ eyeFrameColor })} />
                <ColourField label="Inner colour" value={design.eyeDotColor} onChange={(eyeDotColor) => set({ eyeDotColor })} />
              </div>
            </div>

            <div className="card space-y-3">
              <h2 className="font-display text-lg font-bold title-shadow">Frame</h2>
              <Choices options={QR_FRAMES} value={design.frame} label={(p) => FRAME_NAMES[p]} preview={(p) => ({ ...design, frame: p, logo: "none" })} onPick={(frame) => set({ frame })} />
              {design.frame !== "none" ? (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm">
                    <span className="font-semibold">Label</span>
                    <input value={design.frameText} onChange={(e) => set({ frameText: e.target.value })} maxLength={16} className="field mt-1" />
                  </label>
                  <ColourField label="Frame colour" value={design.frameColor} onChange={(frameColor) => set({ frameColor })} />
                </div>
              ) : null}
            </div>

            <div className="card space-y-3">
              <h2 className="font-display text-lg font-bold title-shadow">Logo</h2>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(LOGO_NAMES) as (keyof typeof LOGO_NAMES)[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => (l === "image" && !picture ? fileRef.current?.click() : set({ logo: l }))}
                    className={`btn-ghost min-h-10 text-sm ${design.logo === l ? "border-white ring-1 ring-white" : ""}`}
                  >
                    {LOGO_NAMES[l]}
                  </button>
                ))}
              </div>
              {design.logo === "text" ? (
                <label className="block text-sm">
                  <span className="font-semibold">Word in the middle</span>
                  <input value={design.logoText} onChange={(e) => set({ logoText: e.target.value })} maxLength={8} className="field mt-1" />
                </label>
              ) : null}
              <div className={design.logo === "image" ? "flex items-center gap-3" : "hidden"}>
                {picture ? <img src={picture} alt="" className="size-12 rounded-lg bg-white object-contain" /> : null}
                <button type="button" className="btn-ghost min-h-10 text-sm" onClick={() => fileRef.current?.click()}>
                  <Icon name="upload" size={16} /> {picture ? "Change picture" : "Choose a picture"}
                </button>
              </div>
              <input ref={fileRef} name="logoFile" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => choosePicture(e.target.files?.[0])} />
              <p className="text-xs text-muted">A logo hides part of the code, so KOBA adds extra error correction. Keep it simple and test a scan.</p>
            </div>
          </section>
        ) : null}
      </div>

      <aside className="order-first lg:sticky lg:top-20 lg:order-none lg:self-start">
        <div className="card space-y-3">
          <div className="mx-auto w-full max-w-[200px] overflow-hidden rounded-2xl bg-white/5 lg:max-w-[280px]">
            {svg ? <img src={svgDataUrl(svg)} alt="QR code preview" className="block w-full" /> : <div className="grid aspect-square place-items-center text-sm text-muted">Too much for one code</div>}
          </div>
          {!payload ? <p className="text-center text-xs text-muted">Sample preview. Fill in step 2 to make your code.</p> : null}
          {isTracked && !editing && payload ? <p className="text-center text-xs text-muted">Your short link is made when you save. The pattern changes a little then.</p> : null}
          {warnings.map((w) => (
            <p key={w} className="flex items-start gap-2 text-xs text-koba-gold">
              <Icon name="warning" size={16} className="shrink-0" /> {w}
            </p>
          ))}
          {step === 3 && payload && svg ? (
            <div className="space-y-2">
              {isTracked ? (
                <>
                  <input type="hidden" name="kind" value={kind} />
                  <input type="hidden" name="name" value={name} />
                  <input type="hidden" name="content" value={JSON.stringify(content)} />
                  <input type="hidden" name="design" value={JSON.stringify(design)} />
                  <input type="hidden" name="keepPicture" value={picture && editing?.logoImage === picture ? "1" : ""} />
                  {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
                  <PendingButton className="btn-go w-full" pending="Saving…">
                    <Icon name="save" size={18} /> {editing ? "Save changes" : "Save QR code"}
                  </PendingButton>
                </>
              ) : (
                <>
                  <button type="button" className="btn-go w-full" onClick={() => void downloadQrPng(svg, fileName)}>
                    <Icon name="download" size={18} /> Download PNG
                  </button>
                  <button type="button" className="btn-ghost w-full" onClick={() => downloadQrSvg(svg, fileName)}>
                    Download SVG (for print)
                  </button>
                  {mode === "free" && kind === "url" ? (
                    <div className="space-y-2 border-t border-line pt-3">
                      <p className="text-sm font-semibold">Show it in game</p>
                      <p className="text-xs text-muted">Rust chat is text only, so in game the code is plain white squares. Your colours, logo and frame stay on the PNG.</p>
                      <a href={`/tools/qr/game?${new URLSearchParams({ url: payload, design: JSON.stringify({ ...design, logo: design.logo === "image" ? "none" : design.logo }) })}`} className="btn-primary w-full">
                        <Icon name="broadcast" size={18} /> Send to my game server
                      </a>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );

  return mode === "guild" && saveAction ? (
    <form action={saveAction}>
      {body}
    </form>
  ) : (
    body
  );
}

function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="block min-w-0 text-sm">
      <span className="font-semibold">{label}</span>
      <span className="mt-1 flex min-w-0 items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="size-11 shrink-0 cursor-pointer rounded-lg border border-line bg-transparent" aria-label={`${label} picker`} />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toUpperCase());
          }}
          maxLength={7}
          className="field min-w-0 font-mono"
          aria-label={label}
        />
      </span>
    </label>
  );
}

/** Option buttons, each with a tiny drawing of the code in that style. */
function Choices<T extends string>({ options, value, label, preview, onPick }: { options: readonly T[]; value: T; label: (v: T) => string; preview: (v: T) => QrDesign; onPick: (v: T) => void }) {
  const pics = useMemo(() => options.map((o) => svgDataUrl(renderQrSvg("KOBA", preview(o), { scale: 3 }))), [options, preview]);
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {options.map((o, i) => (
        <button key={o} type="button" onClick={() => onPick(o)} className={`flex w-20 shrink-0 flex-col items-center gap-1 rounded-xl border-2 p-1.5 text-xs ${value === o ? "border-white" : "border-transparent bg-[#0d1433]"}`} aria-pressed={value === o}>
          <img src={pics[i]} alt="" className="w-full rounded" />
          {label(o)}
        </button>
      ))}
    </div>
  );
}
