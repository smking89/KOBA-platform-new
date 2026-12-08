"use client";
import { useRef, useState } from "react";
import { CONDITIONS, PLACEHOLDERS, checkTemplate, renderKillTemplate, sampleContext } from "@kobabot/core/killfeed-template";
import { Icon } from "./Icon";

const ctx = sampleContext();
const GROUPS = [...new Set(PLACEHOLDERS.map((p) => p.group))];

/** Discord-style bold for the preview only; everything else shows as typed. */
function Preview({ text }: { text: string }) {
  const parts = text.replace(/\\([\\*_~`|>#[\]()])/g, "$1").split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : <span key={i}>{p}</span>))}</>;
}

/**
 * The killfeed message editor: type a template, tap a placeholder to put it where the cursor is,
 * and see it filled in with sample players as you type. Several templates = one picked at random.
 */
export function KillfeedEditor({ name, initial, max, label }: { name: string; initial: string[]; max: number; label: string }) {
  const [templates, setTemplates] = useState(initial.length ? initial : [""]);
  const [focus, setFocus] = useState(0);
  const [variant, setVariant] = useState(0);
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);

  const insert = (token: string) => {
    const el = refs.current[focus];
    const t = templates[focus] ?? "";
    const at = el ? el.selectionStart : t.length;
    const end = el ? el.selectionEnd : t.length;
    const next = t.slice(0, at) + token + t.slice(end);
    setTemplates(templates.map((x, i) => (i === focus ? next : x)));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };

  return (
    <div className="space-y-3">
      {templates.map((t, i) => {
        const problem = t.trim() ? checkTemplate(t) : null;
        return (
          <div key={i} className="rounded-2xl border border-line bg-[#0d1433] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold">{templates.length > 1 ? `${label} ${i + 1}` : label}</span>
              {templates.length > 1 ? (
                <button type="button" onClick={() => setTemplates(templates.filter((_, j) => j !== i))} className="grid size-9 place-items-center text-muted hover:text-white" aria-label="Remove">
                  <Icon name="close" size={18} />
                </button>
              ) : null}
            </div>
            <textarea
              ref={(el) => {
                refs.current[i] = el;
              }}
              name={name}
              value={t}
              onFocus={() => setFocus(i)}
              onChange={(e) => setTemplates(templates.map((x, j) => (j === i ? e.target.value : x)))}
              rows={3}
              maxLength={1000}
              placeholder="{KillerPlayerName} killed {VictimPlayerName} from {Distance}"
              className="field font-mono text-sm"
            />
            {problem ? (
              <p className="mt-2 flex items-center gap-2 text-sm text-koba-gold">
                <Icon name="warning" size={16} /> {problem}
              </p>
            ) : null}
            <div className="mt-2 rounded-xl border-l-4 border-koba-red bg-[#2b2d31] px-3 py-2 text-[15px] text-[#dbdee1]">
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-muted">Preview</p>
              <Preview text={t.trim() ? renderKillTemplate(t, ctx, (n) => variant % n) : "Write a message above."} />
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {templates.length < max ? (
          <button type="button" onClick={() => setTemplates([...templates, ""])} className="btn-ghost min-h-10 text-sm">
            <Icon name="plus" size={18} /> Add another
          </button>
        ) : null}
        <button type="button" onClick={() => setVariant(variant + 1)} className="btn-ghost min-h-10 text-sm">
          <Icon name="reset" size={18} /> Next variant
        </button>
      </div>

      <details className="rounded-2xl border border-line bg-[#0d1433] p-3">
        <summary className="cursor-pointer font-display font-bold">Placeholders: tap to insert</summary>
        <p className="mt-2 text-xs text-muted">Inserted where your cursor is. A gold dot means Helios has it too, so copied Helios templates keep working.</p>
        {GROUPS.map((g) => (
          <div key={g} className="mt-3">
            <p className="stat-label mb-1.5">{g}</p>
            <div className="flex flex-wrap gap-1.5">
              {PLACEHOLDERS.filter((p) => p.group === g).map((p) => (
                <button key={p.key} type="button" title={p.hint} onClick={() => insert(`{${p.key}}`)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-mono text-xs hover:border-white/40">
                  {p.helios ? <span className="size-1.5 rounded-full bg-koba-gold" aria-label="Also on Helios" /> : null}
                  {p.key}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="mt-3">
          <p className="stat-label mb-1.5">Show only when</p>
          <div className="flex flex-wrap gap-1.5">
            {CONDITIONS.map((c) => (
              <button key={c.key} type="button" title={c.hint} onClick={() => insert(`{if:${c.key}}{/if}`)} className="inline-flex min-h-9 items-center rounded-full border border-line bg-surface px-3 font-mono text-xs hover:border-white/40">
                if:{c.key}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            Put words between <code>{"{if:Rival}"}</code> and <code>{"{/if}"}</code> to show them only then. Split variants with <code>|</code> and one is picked at random.
          </p>
        </div>
      </details>
    </div>
  );
}
