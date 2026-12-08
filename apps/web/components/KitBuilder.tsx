"use client";
import { useEffect, useMemo, useState } from "react";
import { CONSOLE_ITEMS, ITEM_CATEGORIES, getItem, searchItems } from "@kobabot/core/items";
import { KIT_SLOTS, type Kit, type KitContainer, type KitItem, checkKit, decodeKit, encodeKit, kitCommands, parseKitInfo, parseKitList } from "@kobabot/core/kits";
import { Icon } from "./Icon";
import { ItemImage } from "./ItemImage";

type Slot = { container: KitContainer; slot: number };
type SkinRow = { id: number; name: string; image: string | null };
const DRAFTS = "koba.kits.v1";
const isItem = (s: string) => !!getItem(s);

/**
 * The public KOBA kit builder. No login: drafts stay in this browser, share links carry the kit.
 * Optionally connect your own server to pull every kit from it and send kits back.
 */
export function KitBuilder({ initial }: { initial?: string }) {
  const [kit, setKit] = useState<Kit>(() => (initial ? decodeKit(initial) : null) ?? { name: "Starter", items: [] });
  const [sel, setSel] = useState<Slot>({ container: "Main", slot: 0 });
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | undefined>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  const [skins, setSkins] = useState<SkinRow[] | null>(null);

  useEffect(() => {
    try {
      setDrafts(JSON.parse(localStorage.getItem(DRAFTS) ?? "{}") as Record<string, string>);
    } catch {
      setDrafts({});
    }
  }, []);

  const at = (s: Slot) => kit.items.find((i) => i.container === s.container && i.slot === s.slot);
  const current = at(sel);
  const results = useMemo(() => {
    const pool = sel.container === "Wear" ? CONSOLE_ITEMS.filter((i) => i.category === "attire") : CONSOLE_ITEMS;
    return searchItems(query, { category: sel.container === "Wear" ? "attire" : category, items: pool, limit: 40 });
  }, [query, category, sel.container]);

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

  const put = (patch: Partial<KitItem> & { shortname?: string }) =>
    setKit((k) => {
      const others = k.items.filter((i) => !(i.container === sel.container && i.slot === sel.slot));
      const base = at(sel);
      if (!base && !patch.shortname) return k;
      const next: KitItem = { shortname: base?.shortname ?? patch.shortname!, amount: 1, condition: 1, container: sel.container, slot: sel.slot, skinId: null, ...base, ...patch };
      if (patch.shortname && patch.shortname !== base?.shortname) next.skinId = null;
      return { ...k, items: [...others, next] };
    });
  const pick = (shortname: string) => {
    put({ shortname });
    // Move on to the next empty slot in the same section.
    const max = KIT_SLOTS.find((s) => s.container === sel.container)!.count;
    for (let n = 1; n < max; n++) {
      const s = { container: sel.container, slot: (sel.slot + n) % max };
      if (!at(s)) return setSel(s);
    }
  };
  const clear = () => setKit((k) => ({ ...k, items: k.items.filter((i) => !(i.container === sel.container && i.slot === sel.slot)) }));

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

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <section className="card space-y-3">
          <label className="block text-sm font-semibold">
            Kit name
            <input value={kit.name} onChange={(e) => setKit({ ...kit, name: e.target.value.slice(0, 48) })} className="field mt-1.5" />
          </label>
          {KIT_SLOTS.map((group) => (
            <div key={group.container}>
              <p className="stat-label mb-1.5">{group.label}</p>
              <div className={`grid gap-1.5 ${group.container === "Main" ? "grid-cols-6" : group.container === "Wear" ? "grid-cols-7" : "grid-cols-6"}`}>
                {Array.from({ length: group.count }, (_, slot) => {
                  const s = { container: group.container, slot };
                  const it = at(s);
                  const on = sel.container === s.container && sel.slot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSel(s)}
                      aria-label={`${group.label} slot ${slot + 1}${it ? `: ${getItem(it.shortname)?.name ?? it.shortname} x${it.amount}` : ", empty"}`}
                      aria-pressed={on}
                      className={`relative grid aspect-square place-items-center rounded-lg border bg-[#0d1433] ${on ? "border-white ring-1 ring-white" : "border-line"}`}
                    >
                      {it ? <ItemImage shortname={it.shortname} category={getItem(it.shortname)?.category} size="md" /> : null}
                      {it && it.amount > 1 ? <span className="absolute right-0.5 bottom-0 text-[10px] font-bold">x{it.amount}</span> : null}
                      {it?.skinId ? <Icon name="skins" size={12} className="absolute top-0.5 left-0.5 text-koba-gold" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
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
          {note ? <p className="text-xs text-muted" role="status">{note}</p> : null}
          {Object.keys(drafts).length ? (
            <div>
              <p className="stat-label mb-1.5">Your drafts (this browser)</p>
              <ul className="flex flex-wrap gap-2">
                {Object.entries(drafts).map(([name, code]) => (
                  <li key={name} className="flex items-center rounded-full border border-line">
                    <button type="button" onClick={() => setKit(decodeKit(code) ?? kit)} className="min-h-9 px-3 text-sm">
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

        <ServerLink kit={kit} commands={commands} onLoad={(k) => setKit(k)} />
      </div>

      <aside className="space-y-4 lg:sticky lg:top-16 lg:self-start">
        <section className="card space-y-3">
          <p className="stat-label">
            {KIT_SLOTS.find((s) => s.container === sel.container)!.label} slot {sel.slot + 1}
          </p>
          {current ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <ItemImage shortname={current.shortname} category={getItem(current.shortname)?.category} size="lg" />
                <span className="flex-1 font-semibold">{getItem(current.shortname)?.name ?? current.shortname}</span>
                <button type="button" onClick={clear} className="grid size-10 place-items-center text-muted hover:text-white" aria-label="Empty this slot">
                  <Icon name="trash" size={18} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-semibold">
                  Amount
                  <input type="number" inputMode="numeric" min={1} max={99999} value={current.amount} onChange={(e) => put({ amount: Math.max(1, Math.min(99999, Number.parseInt(e.target.value, 10) || 1)) })} className="field mt-1.5" />
                </label>
                <label className="block text-sm font-semibold">
                  Condition {Math.round(current.condition * 100)}%
                  <input type="range" min={0} max={100} value={Math.round(current.condition * 100)} onChange={(e) => put({ condition: Number(e.target.value) / 100 })} className="mt-3 w-full accent-[#f80801]" />
                </label>
              </div>
              <SkinPicker skins={skins} value={current.skinId ?? null} onPick={(id) => put({ skinId: id })} />
            </div>
          ) : (
            <p className="text-sm text-muted">Empty. Pick an item below.</p>
          )}
        </section>
        <section className="card space-y-3">
          <div className="relative">
            <Icon name="search" size={18} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search items" aria-label="Search items" className="field pl-9" />
          </div>
          {sel.container !== "Wear" ? (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button type="button" onClick={() => setCategory(undefined)} className={`min-h-9 shrink-0 rounded-full border px-3 text-xs ${!category ? "border-white ring-1 ring-white" : "border-line"}`}>
                All
              </button>
              {ITEM_CATEGORIES.map((c) => (
                <button key={c.id} type="button" onClick={() => setCategory(c.id)} className={`min-h-9 shrink-0 rounded-full border px-3 text-xs ${category === c.id ? "border-white ring-1 ring-white" : "border-line"}`}>
                  {c.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted">Gear slots take clothing and armour only.</p>
          )}
          <ul className="grid max-h-[420px] grid-cols-4 gap-1.5 overflow-y-auto">
            {results.map((i) => (
              <li key={i.shortname}>
                <button type="button" onClick={() => pick(i.shortname)} title={i.name} className="grid w-full justify-items-center gap-1 rounded-lg border border-line bg-[#0d1433] p-1.5 hover:border-white/60">
                  <ItemImage shortname={i.shortname} category={i.category} size="md" />
                  <span className="line-clamp-2 text-center text-[10px] leading-tight">{i.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}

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
