"use client";
import { useMemo, useState } from "react";
import { DEFAULT_SET, MODULE_SETS, SERVER_MODULES, composeLayout, moduleRoles, normaliseModules, type ModuleId } from "@kobabot/core/modules";
import { Icon, type IconName } from "./Icon";

type Action = (fd: FormData) => void | Promise<void>;

/** Pick a set, add or remove modules, recolour roles and preview, then build or save as a template. */
export function ModuleWizard({ initial, colors: initialColors, official, build, save }: { initial: string[]; colors: Record<string, string>; official: boolean; build: Action; save: Action }) {
  const startSet = MODULE_SETS.find((s) => s.modules.length && s.modules.join() === normaliseModules(initial).join())?.id ?? (initial.length ? "custom" : DEFAULT_SET);
  const [set, setSet] = useState(startSet);
  const [mods, setMods] = useState<ModuleId[]>(normaliseModules(initial.length ? initial : MODULE_SETS.find((s) => s.id === DEFAULT_SET)!.modules));
  const [colors, setColors] = useState<Record<string, string>>(initialColors);
  const [step, setStep] = useState(1);
  const sets = MODULE_SETS.filter((s) => !s.officialTemplateId || official);
  const hq = set === "koba-hq";
  const layout = useMemo(() => composeLayout(mods, colors), [mods, colors]);
  const roles = useMemo(() => moduleRoles(mods), [mods]);
  const channelCount = layout.categories.reduce((n, c) => n + (c.channels?.length ?? 0), 0);

  const pickSet = (id: string) => {
    setSet(id);
    const s = MODULE_SETS.find((x) => x.id === id);
    if (s && s.modules.length) setMods(normaliseModules(s.modules));
  };
  const toggle = (id: ModuleId) => {
    setSet("custom");
    setMods(normaliseModules(mods.includes(id) ? mods.filter((m) => m !== id) : [...mods, id]));
  };
  const hidden = (
    <>
      <input type="hidden" name="set" value={set} />
      {mods.map((m) => (
        <input key={m} type="hidden" name="module" value={m} />
      ))}
      {roles.map((r) => (
        <input key={r.name} type="hidden" name={`color:${r.name}`} value={colors[r.name] ?? r.color} />
      ))}
    </>
  );
  const StepHead = ({ n, title }: { n: number; title: string }) => (
    <button type="button" onClick={() => setStep(n)} aria-expanded={step === n} className="flex w-full items-center gap-2 text-left font-display text-lg font-bold">
      <span className={`grid size-7 place-items-center rounded-full border text-sm ${step > n ? "border-koba-green text-koba-green" : step === n ? "border-koba-gold text-koba-gold" : "border-line"}`}>{step > n ? <Icon name="check" size={16} /> : n}</span>
      {title}
    </button>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-3">
        <section className="card space-y-3">
          <StepHead n={1} title="Pick a starting set" />
          {step === 1 ? (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                {sets.map((s) => (
                  <button key={s.id} type="button" onClick={() => pickSet(s.id)} aria-pressed={set === s.id} className={`rounded-xl border p-3 text-left ${set === s.id ? "border-white ring-1 ring-white" : "border-line"}`}>
                    <span className="flex items-center gap-2 font-bold">
                      {s.name}
                      {s.id === DEFAULT_SET ? <span className="text-[10px] font-bold text-koba-gold uppercase">Default</span> : null}
                      {s.officialTemplateId ? <Icon name="lock" size={14} /> : null}
                    </span>
                    <span className="block text-xs text-muted">{s.description}</span>
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setStep(hq ? 4 : 2)} className="btn-primary">
                Next
              </button>
            </>
          ) : null}
        </section>
        {!hq ? (
          <>
            <section className="card space-y-3">
              <StepHead n={2} title="Add or remove modules" />
              {step === 2 ? (
                <>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {SERVER_MODULES.map((m) => {
                      const on = mods.includes(m.id);
                      return (
                        <li key={m.id}>
                          <button type="button" disabled={m.required} onClick={() => toggle(m.id)} aria-pressed={on} className={`flex w-full gap-3 rounded-xl border p-3 text-left disabled:opacity-80 ${on ? "border-white ring-1 ring-white" : "border-line"}`}>
                            <Icon name={m.icon as IconName} size={22} active={on} className={on ? "" : "text-white"} />
                            <span className="flex-1">
                              <span className="flex items-center gap-1.5 font-bold">
                                {m.name} {m.required ? <Icon name="lock" size={12} className="text-muted" /> : null}
                              </span>
                              <span className="block text-xs text-muted">{m.description}</span>
                            </span>
                            <Icon name={on ? "check" : "plus"} size={18} className={on ? "text-koba-green" : "text-muted"} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <button type="button" onClick={() => setStep(3)} className="btn-primary">
                    Next
                  </button>
                </>
              ) : null}
            </section>
            <section className="card space-y-3">
              <StepHead n={3} title="Role colours" />
              {step === 3 ? (
                <>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {roles.map((r) => (
                      <li key={r.name} className="flex items-center gap-3">
                        <input type="color" value={colors[r.name] ?? r.color} onChange={(e) => setColors({ ...colors, [r.name]: e.target.value.toUpperCase() })} aria-label={`${r.name} colour`} className="size-10 cursor-pointer rounded-lg border border-line bg-transparent" />
                        <span className="font-semibold" style={{ color: colors[r.name] ?? r.color }}>
                          {r.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setColors({})} className="btn-ghost">
                      KOBA colours
                    </button>
                    <button type="button" onClick={() => setStep(4)} className="btn-primary">
                      Next
                    </button>
                  </div>
                </>
              ) : null}
            </section>
          </>
        ) : null}
        <section className="card space-y-3">
          <StepHead n={4} title="Build it" />
          {step === 4 ? (
            <>
              <p className="text-sm text-soft">{hq ? "Applies the official KOBA HQ layout." : "KOBAbot adds the roles and channels you don't have yet. Nothing you already have is deleted or renamed."}</p>
              <form action={build} className="space-y-3">
                {hidden}
                {!hq ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="panels" value="on" defaultChecked onChange={(e) => (e.currentTarget.value = e.currentTarget.checked ? "on" : "off")} className="size-4 accent-koba-red" /> Post KOBAbot panels in the new channels
                  </label>
                ) : null}
                <button className="btn-primary w-full">Build my server</button>
              </form>
              {!hq ? (
                <form action={save} className="flex gap-2 border-t border-line pt-3">
                  {hidden}
                  <input name="name" required maxLength={60} placeholder="Template name" aria-label="Template name" className="field" />
                  <button className="btn-ghost shrink-0 inline-flex items-center gap-1.5">
                    <Icon name="save" size={18} /> Save
                  </button>
                </form>
              ) : null}
            </>
          ) : null}
        </section>
      </div>
      <aside className="card space-y-3 lg:sticky lg:top-4 lg:self-start" aria-label="Preview">
        <h2 className="font-display text-lg font-bold">Preview</h2>
        {hq ? (
          <p className="text-sm text-muted">The official KOBA HQ layout.</p>
        ) : (
          <>
            <p className="text-xs text-muted">
              {layout.roles.length} roles · {layout.categories.length} categories · {channelCount} channels
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {layout.roles.map((r) => (
                <li key={r.name} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs">
                  <span className="size-2 rounded-full" style={{ backgroundColor: r.color }} aria-hidden /> {r.name}
                </li>
              ))}
            </ul>
            <div className="max-h-[60vh] space-y-2 overflow-auto rounded-xl bg-black/30 p-3 text-sm">
              {layout.categories.map((c) => (
                <div key={c.name}>
                  <p className="flex items-center gap-1 text-xs font-bold tracking-wide text-muted uppercase">
                    {c.name} {c.overwrites?.some((o) => o.role === "@everyone" && o.deny?.includes("ViewChannel")) ? <Icon name="lock" size={12} /> : null}
                  </p>
                  <ul className="mt-0.5 space-y-0.5 pl-1">
                    {c.channels?.map((ch) => (
                      <li key={ch.name} className="flex items-center gap-1.5 text-soft">
                        <Icon name={ch.type === "voice" ? "voice" : ch.type === "announcement" ? "announce" : "channel"} size={14} className="text-muted" />
                        {ch.name}
                        {ch.panel ? <span className="text-[10px] text-koba-gold uppercase">panel</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
