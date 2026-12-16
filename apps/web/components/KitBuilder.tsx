"use client";
import { type DragEvent, useEffect, useMemo, useState } from "react";
import { ITEM_CATEGORIES, getItem, isWearable, searchItems } from "@kobabot/core/items";
import { KIT_SLOTS, type Kit, type KitContainer, type KitItem, checkKit, decodeKit, encodeKit, kitCommands, parseKitInfo, parseKitList } from "@kobabot/core/kits";
import { Icon } from "./Icon";
import { ItemImage } from "./ItemImage";

type Slot = { container: KitContainer; slot: number };
type SkinRow = { id: number; name: string; image: string | null };
const DRAFTS = "koba.kits.v1";
const isItem = (s: string) => !!getItem(s);

/**
 * The public KOBA kit builder. No login: drafts stay in this browser, share links carry the kit.
 * Works like an inventory: pick an item in the gallery, set the amount and choose where it goes
 * (Wear, Main or Belt). Click a placed item to change its amount, condition or skin, move it to
 * another section, or remove it. Items can also be dragged between slots. Only wearable items
 * (clothing, armour, backpacks…) can go in Wear.
 * Optionally connect your own server to pull every kit from it and send kits back.
 */
export function KitBuilder({ initial }: { initial?: string }) {
  const [kit, setKit] = useState<Kit>(() => (initial ? decodeKit(initial) : null) ?? { name: "Starter", items: [] });
  /** The slot being edited (filled) or chosen as the next place to put an item (empty). */
  const [sel, setSel] = useState<Slot | null>(null);
  /** The gallery item being placed, with its amount. */
  const [picked, setPicked] = useState<{ shortname: string; amount: number } | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | undefined>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  const [skins, setSkins] = useState<SkinRow[] | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);

  useEffect(() => {
    try {
      setDrafts(JSON.parse(localStorage.getItem(DRAFTS) ?? "{}") as Record<string, string>);
    } catch {
      setDrafts({});
    }
  }, []);

  const at = (s: Slot | null, items = kit.items) => (s ? items.find((i) => i.container === s.container && i.slot === s.slot) : undefined);
  const current = at(sel);
  const results = useMemo(() => searchItems(query, { category, limit: 120 }), [query, category]);
  const nameOf = (shortname: string) => getItem(shortname)?.name ?? shortname;
  const countIn = (c: KitContainer) => kit.items.filter((i) => i.container === c).length;
  const sizeOf = (c: KitContainer) => KIT_SLOTS.find((s) => s.container === c)!.count;
  const labelOf = (c: KitContainer) => KIT_SLOTS.find((s) => s.container === c)!.label;

  // Skins for the selected item, from the KOBA skin catalogue.
  useEffect(() => {
    setSkins(null);
    if (!current) return;
    const ctrl = new AbortController();
    fetch(`/api/skins?item=${encodeURIComponent(current.shortname)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { skins: [] }))
      .then((j: { skins: SkinRow[] }) => setSkins(j.skins))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [current?.shortname]);

  /** The first empty slot in a section, preferring `prefer` when it is empty and in that section. */
  const freeSlot = (c: KitContainer, items: KitItem[], prefer?: Slot | null): Slot | null => {
    if (prefer && prefer.container === c && !at(prefer, items)) return prefer;
    for (let slot = 0; slot < sizeOf(c); slot++) if (!at({ container: c, slot }, items)) return { container: c, slot };
    return null;
  };
  const wearBlock = (shortname: string) => `${nameOf(shortname)} can't be worn. Only clothing, armour and backpacks go in Wear.`;

  /** Puts a gallery item into a section (or an exact slot). */
  const place = (shortname: string, amount: number, where: KitContainer | Slot) => {
    const c = typeof where === "string" ? where : where.container;
    if (c === "Wear" && !isWearable(shortname)) return setNote(wearBlock(shortname));
    const target = typeof where === "string" ? freeSlot(c, kit.items, sel) : where;
    if (!target) return setNote(`${labelOf(c)} is full. Remove something first.`);
    const old = at(target);
    const item: KitItem = { shortname, amount: clampAmount(amount), condition: 1, container: target.container, slot: target.slot, skinId: null };
    setKit((k) => ({ ...k, items: [...k.items.filter((i) => i !== old), item] }));
    setNote(`${nameOf(shortname)}${amount > 1 ? ` x${amount}` : ""} added to ${labelOf(target.container)}${old ? `, replacing ${nameOf(old.shortname)}` : ""}.`);
    setPicked(null);
    setSel(target);
  };

  /** Moves a placed item to another slot, swapping with what is there when both still fit. */
  const move = (from: Slot, to: KitContainer | Slot) => {
    const it = at(from);
    if (!it) return;
    const c = typeof to === "string" ? to : to.container;
    if (c === from.container && typeof to === "string") return;
    if (c === "Wear" && !isWearable(it.shortname)) return setNote(wearBlock(it.shortname));
    const target = typeof to === "string" ? freeSlot(c, kit.items) : to;
    if (!target) return setNote(`${labelOf(c)} is full. Remove something first.`);
    if (target.container === from.container && target.slot === from.slot) return;
    const other = at(target);
    if (other && from.container === "Wear" && !isWearable(other.shortname)) return setNote(`Can't swap: ${wearBlock(other.shortname)}`);
    setKit((k) => ({
      ...k,
      items: k.items.map((i) =>
        i === it ? { ...i, container: target.container, slot: target.slot } : i === other ? { ...i, container: from.container, slot: from.slot } : i,
      ),
    }));
    setSel(target);
    setNote(null);
  };

  const edit = (patch: Partial<KitItem>) => {
    if (!current) return;
    setKit((k) => ({ ...k, items: k.items.map((i) => (i === current ? { ...i, ...patch } : i)) }));
  };
  const remove = (s: Slot) => {
    const it = at(s);
    if (!it) return;
    setKit((k) => ({ ...k, items: k.items.filter((i) => i !== it) }));
    setNote(`Removed ${nameOf(it.shortname)}.`);
  };
  const reset = () => {
    setKit((k) => ({ ...k, items: [] }));
    setSel(null);
    setNote("Kit cleared.");
  };

  // Drag and drop: from the gallery ("new:<shortname>") or from a slot ("slot:<container>:<n>").
  const onDrop = (e: DragEvent, to: Slot) => {
    e.preventDefault();
    setDragOver(null);
    const data = e.dataTransfer.getData("text/plain");
    if (data.startsWith("new:")) {
      const shortname = data.slice(4);
      place(shortname, picked?.shortname === shortname ? picked.amount : 1, to);
    } else if (data.startsWith("slot:")) {
      const [, c, n] = data.split(":");
      move({ container: c as KitContainer, slot: Number(n) }, to);
    }
  };

  const problem = checkKit(kit, isItem);
  const commands = problem ? [] : kitCommands(kit);
  const share = typeof window !== "undefined" && !problem ? `${location.origin}/kits?kit=${encodeKit(kit)}` : "";

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNote(`${what} copied.`);
    } catch {
      setNote("Couldn't copy. Select the text and copy it yourself.");
    }
  };
  const saveDraft = () => {
    const next = { ...drafts, [kit.name.trim() || "Untitled"]: encodeKit(kit) };
    setDrafts(next);
    localStorage.setItem(DRAFTS, JSON.stringify(next));
    setNote("Saved in this browser.");
  };
  const deleteDraft = (name: string) => {
    const next = { ...drafts };
    delete next[name];
    setDrafts(next);
    localStorage.setItem(DRAFTS, JSON.stringify(next));
  };

  const pickedWearable = picked ? isWearable(picked.shortname) : false;

  return (
    <div className="space-y-4">
      <section className="card grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="block text-sm font-semibold">
          Kit name
          <input value={kit.name} onChange={(e) => setKit({ ...kit, name: e.target.value.slice(0, 48) })} className="field mt-1.5" />
        </label>
        <button type="button" onClick={reset} disabled={!kit.items.length} className="btn-ghost">
          <Icon name="reset" size={18} /> Clear kit
        </button>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* ---------- item gallery ---------- */}
        <section className="card space-y-3 lg:sticky lg:top-16 lg:self-start">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold title-shadow">Items</h2>
            <span className="text-xs text-muted">{results.length >= 120 ? "120+" : results.length} shown</span>
          </div>
          <div className="relative">
            <Icon name="search" size={18} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search items, e.g. large backpack" aria-label="Search items" className="field pl-9" />
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button type="button" onClick={() => setCategory(undefined)} className={`min-h-9 shrink-0 rounded-full border px-3 text-xs ${!category ? "border-white ring-1 ring-white" : "border-line"}`}>
              All
            </button>
            {ITEM_CATEGORIES.map((c) => (
              <button key={c.id} type="button" onClick={() => setCategory(c.id)} className={`min-h-9 shrink-0 rounded-full border px-3 text-xs ${category === c.id ? "border-white ring-1 ring-white" : "border-line"}`}>
                {c.id === "attire" ? "Wearable" : c.label}
              </button>
            ))}
          </div>

          {picked ? (
            <div className="space-y-3 rounded-xl border border-white/40 bg-black/40 p-3" role="dialog" aria-label={`Add ${nameOf(picked.shortname)}`}>
              <div className="flex items-center gap-3">
                <ItemImage shortname={picked.shortname} category={getItem(picked.shortname)?.category} size="lg" />
                <span className="flex-1 font-semibold">{nameOf(picked.shortname)}</span>
                <button type="button" onClick={() => setPicked(null)} className="grid size-9 place-items-center text-muted hover:text-white" aria-label="Cancel">
                  <Icon name="close" size={16} />
                </button>
              </div>
              <label className="flex items-center gap-3 text-sm font-semibold">
                Amount
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={99999}
                  value={picked.amount}
                  onChange={(e) => setPicked({ ...picked, amount: clampAmount(Number.parseInt(e.target.value, 10)) })}
                  className="field w-28"
                />
              </label>
              <div>
                <p className="mb-1.5 text-xs text-muted">Put it in:</p>
                <div className="grid grid-cols-3 gap-2">
                  {KIT_SLOTS.map((g) => {
                    const blocked = g.container === "Wear" && !pickedWearable;
                    const full = countIn(g.container) >= g.count;
                    return (
                      <button
                        key={g.container}
                        type="button"
                        disabled={blocked || full}
                        title={blocked ? "Only wearable items go in Wear" : full ? `${g.label} is full` : undefined}
                        onClick={() => place(picked.shortname, picked.amount, g.container)}
                        className={`min-h-10 rounded-lg px-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-35 ${CONTAINER_STYLE[g.container].button}`}
                      >
                        {g.container}
                      </button>
                    );
                  })}
                </div>
                {!pickedWearable ? <p className="mt-1.5 text-xs text-muted">This item can&apos;t be worn, so Wear is off.</p> : null}
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted">Click an item, set the amount, then choose Wear, Main or Belt. You can also drag items onto a slot.</p>
          )}

          <ul className="grid max-h-[520px] grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-5">
            {results.map((i) => {
              const on = picked?.shortname === i.shortname;
              return (
                <li key={i.shortname}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", `new:${i.shortname}`)}
                    onClick={() => setPicked(on ? null : { shortname: i.shortname, amount: 1 })}
                    title={i.name}
                    aria-pressed={on}
                    className={`grid w-full justify-items-center gap-1 rounded-lg border bg-[#0d1433] p-1.5 hover:border-white/60 ${on ? "border-koba-gold ring-1 ring-koba-gold" : "border-line"}`}
                  >
                    <ItemImage shortname={i.shortname} category={i.category} size="md" />
                    <span className="line-clamp-2 text-center text-[10px] leading-tight">{i.name}</span>
                  </button>
                </li>
              );
            })}
            {!results.length ? <li className="col-span-full p-3 text-sm text-muted">No items match.</li> : null}
          </ul>
        </section>

        {/* ---------- the kit, laid out like the inventory ---------- */}
        <div className="space-y-4">
          <section className="card space-y-4">
            <h2 className="text-center font-display text-xl font-bold title-shadow">{kit.name.trim() || "Untitled"}</h2>
            {KIT_SLOTS.map((group) => (
              <div key={group.container}>
                <p className={`mb-1.5 flex items-center justify-between text-xs font-bold tracking-wider uppercase ${CONTAINER_STYLE[group.container].text}`}>
                  <span>
                    {group.container} <span className="font-normal text-muted normal-case">({group.label.toLowerCase()})</span>
                  </span>
                  <span className="font-normal text-muted">
                    {countIn(group.container)}/{group.count}
                  </span>
                </p>
                <div className={`grid gap-1.5 ${group.container === "Wear" ? "grid-cols-7" : "grid-cols-6"}`}>
                  {Array.from({ length: group.count }, (_, slot) => {
                    const s = { container: group.container, slot };
                    const it = at(s);
                    const on = sel?.container === s.container && sel.slot === slot;
                    const key = `${s.container}:${slot}`;
                    return (
                      <button
                        key={slot}
                        type="button"
                        draggable={!!it}
                        onDragStart={(e) => e.dataTransfer.setData("text/plain", `slot:${key}`)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOver(key);
                        }}
                        onDragLeave={() => setDragOver((d) => (d === key ? null : d))}
                        onDrop={(e) => onDrop(e, s)}
                        onClick={() => {
                          if (!it && picked) return place(picked.shortname, picked.amount, s);
                          setSel(on ? null : s);
                        }}
                        aria-label={`${group.container} slot ${slot + 1}${it ? `: ${nameOf(it.shortname)} x${it.amount}` : ", empty"}`}
                        aria-pressed={on}
                        className={`relative grid aspect-square place-items-center rounded-lg border bg-[#0d1433] ${on ? "border-white ring-1 ring-white" : dragOver === key ? "border-koba-gold" : CONTAINER_STYLE[group.container].border}`}
                      >
                        {it ? <ItemImage shortname={it.shortname} category={getItem(it.shortname)?.category} size="md" /> : null}
                        {it && it.amount > 1 ? <span className="absolute right-0.5 bottom-0 text-[10px] font-bold">x{it.amount}</span> : null}
                        {it?.skinId ? <Icon name="skins" size={12} className="absolute top-0.5 left-0.5 text-koba-gold" /> : null}
                        {it && it.condition < 1 ? <span className="absolute bottom-0 left-0 h-0.5 rounded bg-koba-green" style={{ width: `${Math.round(it.condition * 100)}%` }} /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {sel && current ? (
              <div className="space-y-3 rounded-xl border border-line bg-black/40 p-3">
                <div className="flex items-center gap-3">
                  <ItemImage shortname={current.shortname} category={getItem(current.shortname)?.category} size="lg" />
                  <div className="flex-1">
                    <p className="font-semibold">{nameOf(current.shortname)}</p>
                    <p className="text-xs text-muted">
                      {current.container} slot {current.slot + 1}
                    </p>
                  </div>
                  <button type="button" onClick={() => remove(sel)} className="btn-ghost text-sm" aria-label="Remove this item">
                    <Icon name="trash" size={16} /> Remove
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm font-semibold">
                    Amount
                    <input type="number" inputMode="numeric" min={1} max={99999} value={current.amount} onChange={(e) => edit({ amount: clampAmount(Number.parseInt(e.target.value, 10)) })} className="field mt-1.5" />
                  </label>
                  <label className="block text-sm font-semibold">
                    Condition {Math.round(current.condition * 100)}%
                    <input type="range" min={0} max={100} value={Math.round(current.condition * 100)} onChange={(e) => edit({ condition: Number(e.target.value) / 100 })} className="mt-3 w-full accent-[#f80801]" />
                  </label>
                </div>
                <div>
                  <p className="mb-1.5 text-xs text-muted">Move to:</p>
                  <div className="grid grid-cols-3 gap-2">
                    {KIT_SLOTS.map((g) => {
                      const here = g.container === current.container;
                      const blocked = g.container === "Wear" && !isWearable(current.shortname);
                      const full = !here && countIn(g.container) >= g.count;
                      return (
                        <button
                          key={g.container}
                          type="button"
                          disabled={here || blocked || full}
                          title={blocked ? "Only wearable items go in Wear" : full ? `${g.label} is full` : here ? "It's already here" : undefined}
                          onClick={() => move(sel, g.container)}
                          className={`min-h-10 rounded-lg px-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-35 ${CONTAINER_STYLE[g.container].button}`}
                        >
                          {g.container}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <SkinPicker skins={skins} value={current.skinId ?? null} onPick={(id) => edit({ skinId: id })} />
              </div>
            ) : sel ? (
              <p className="text-sm text-muted">
                {sel.container} slot {sel.slot + 1} is empty. Pick an item and it goes here.
              </p>
            ) : null}
            {note ? (
              <p className="text-xs text-soft" role="status">
                {note}
              </p>
            ) : null}
          </section>

          <section className="card space-y-3">
            <h2 className="font-display text-lg font-bold title-shadow">Console commands</h2>
            {problem ? <p className="text-sm text-koba-gold">{problem}</p> : null}
            {commands.length ? <pre className="max-h-56 overflow-auto rounded-xl bg-black/60 p-3 text-xs leading-relaxed">{commands.join("\n")}</pre> : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!commands.length} onClick={() => copy(commands.join("\n"), "Commands")} className="btn-primary">
                <Icon name="copy" size={18} /> Copy commands
              </button>
              <button type="button" disabled={!share} onClick={() => copy(share, "Share link")} className="btn-ghost">
                <Icon name="link" size={18} /> Copy share link
              </button>
              <button type="button" onClick={saveDraft} className="btn-ghost">
                <Icon name="save" size={18} /> Save draft
              </button>
              {!problem ? (
                <a href={`/market/sell?kit=${encodeKit(kit)}`} className="btn-ghost">
                  <Icon name="market" size={18} /> Sell on the marketplace
                </a>
              ) : null}
            </div>
            {Object.keys(drafts).length ? (
              <div>
                <p className="stat-label mb-1.5">Your drafts (this browser)</p>
                <ul className="flex flex-wrap gap-2">
                  {Object.entries(drafts).map(([name, code]) => (
                    <li key={name} className="flex items-center rounded-full border border-line">
                      <button
                        type="button"
                        onClick={() => {
                          setKit(decodeKit(code) ?? kit);
                          setSel(null);
                        }}
                        className="min-h-9 px-3 text-sm"
                      >
                        {name}
                      </button>
                      <button type="button" onClick={() => deleteDraft(name)} className="grid size-9 place-items-center text-muted hover:text-white" aria-label={`Delete draft ${name}`}>
                        <Icon name="close" size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <ServerLink
            kit={kit}
            commands={commands}
            onLoad={(k) => {
              setKit(k);
              setSel(null);
            }}
          />
        </div>
      </div>
    </div>
  );
}

const clampAmount = (n: number) => Math.max(1, Math.min(99_999, Number.isFinite(n) ? Math.trunc(n) : 1));

const CONTAINER_STYLE: Record<KitContainer, { button: string; text: string; border: string }> = {
  Wear: { button: "bg-[#5b3fa8] text-white hover:bg-[#6c4fc0]", text: "text-[#b9a2ff]", border: "border-[#5b3fa8]/60" },
  Main: { button: "bg-[#13a07a] text-white hover:bg-[#17b88c]", text: "text-[#5fe0b9]", border: "border-[#13a07a]/50" },
  Belt: { button: "bg-[#e89a12] text-black hover:bg-[#f5aa25]", text: "text-[#ffc65c]", border: "border-[#e89a12]/50" },
};

function SkinPicker({ skins, value, onPick }: { skins: SkinRow[] | null; value: number | null; onPick: (id: number | null) => void }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Skin</p>
      <p className="text-xs text-muted">Skins can only be applied by players who own them.</p>
      {skins === null ? <p className="text-xs text-muted">Loading skins…</p> : null}
      {skins && skins.length === 0 ? <p className="text-xs text-muted">No skins in the catalogue for this item yet.</p> : null}
      {skins && skins.length ? (
        <ul className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto">
          <li>
            <button type="button" onClick={() => onPick(null)} aria-pressed={value === null} className={`grid aspect-square w-full place-items-center rounded-lg border text-[10px] ${value === null ? "border-white ring-1 ring-white" : "border-line"}`}>
              Default
            </button>
          </li>
          {skins.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onPick(s.id)} aria-pressed={value === s.id} title={s.name} className={`grid aspect-square w-full place-items-center overflow-hidden rounded-lg border bg-[#0d1433] ${value === s.id ? "border-white ring-1 ring-white" : "border-line"}`}>
                {s.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.image} alt={s.name} loading="lazy" className="size-full object-contain" />
                ) : (
                  <span className="p-1 text-center text-[9px] leading-tight">{s.name}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Connect your own server, no login: pull every kit from it, or send this kit to it. */
function ServerLink({ kit, commands, onLoad }: { kit: Kit; commands: string[]; onLoad: (k: Kit) => void }) {
  const [form, setForm] = useState({ host: "", port: "", password: "" });
  const [token, setToken] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [kits, setKits] = useState<string[] | null>(null);

  const api = async (path: string, body: Record<string, unknown>) => {
    const r = await fetch(`/api/kit-rcon/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { error?: string } & Record<string, unknown>;
    if (!r.ok) throw new Error(j.error ?? "Something went wrong.");
    return j;
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!token) return;
    const bye = () => navigator.sendBeacon("/api/kit-rcon/disconnect", JSON.stringify({ token }));
    window.addEventListener("pagehide", bye);
    return () => window.removeEventListener("pagehide", bye);
  }, [token]);

  const cmd = async (command: string) => String((await api("command", { token, command })).output ?? "");

  return (
    <section className="card space-y-3">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
        <Icon name="plug" size={22} active={!!token} /> Your server
      </h2>
      {!token ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const j = await api("connect", { host: form.host, port: Number(form.port), password: form.password });
              setToken(String(j.token));
              setLabel(String(j.hostname || j.label));
              setForm((f) => ({ ...f, password: "" }));
            });
          }}
        >
          <p className="text-sm text-soft">Pull every kit from your server, edit it here and send it back. No account needed. Your password is only used for this visit and never saved.</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
            <input value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} placeholder="Server IP or host name" aria-label="Server IP or host name" className="field" autoComplete="off" />
            <input value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} placeholder="RCON port" aria-label="WebRCON port" inputMode="numeric" className="field" />
          </div>
          <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="RCON password" aria-label="WebRCON password" className="field" autoComplete="off" />
          <button disabled={busy} className="btn-primary">
            {busy ? "Connecting…" : "Connect"}
          </button>
        </form>
      ) : (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm">
            <Icon name="check" size={16} className="text-koba-green" /> Connected to {label}
          </p>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} type="button" className="btn-ghost" onClick={() => run(async () => setKits(parseKitList(await cmd("kit list"))))}>
              <Icon name="download" size={18} /> Load kits from server
            </button>
            <button
              disabled={busy || !commands.length}
              type="button"
              className="btn-primary"
              onClick={() =>
                run(async () => {
                  for (const c of commands) await cmd(c);
                  setMsg(`Sent "${kit.name}" to the server (${commands.length - 1} items).`);
                })
              }
            >
              <Icon name="upload" size={18} /> Send this kit to the server
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() =>
                run(async () => {
                  await api("disconnect", { token });
                  setToken(null);
                  setKits(null);
                })
              }
            >
              Disconnect
            </button>
          </div>
          {kits ? (
            kits.length ? (
              <ul className="flex flex-wrap gap-2">
                {kits.map((name) => (
                  <li key={name}>
                    <button
                      type="button"
                      disabled={busy}
                      className="min-h-10 rounded-full border border-line px-3 text-sm hover:border-white/60"
                      onClick={() =>
                        run(async () => {
                          const info = parseKitInfo(await cmd(`kit info "${name}"`), isItem);
                          onLoad({ name, items: info.items });
                          setMsg(`Loaded ${name}: ${info.items.length} items${info.unknown.length ? `. Not on the console list: ${info.unknown.join(", ")}` : ""}.`);
                        })
                      }
                    >
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">The server didn&apos;t list any kits.</p>
            )
          ) : null}
        </div>
      )}
      {msg ? (
        <p className="text-sm text-soft" role="status">
          {msg}
        </p>
      ) : null}
    </section>
  );
}
