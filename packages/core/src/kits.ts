/**
 * The KOBA kit builder's logic, shared by the public no-login builder, the marketplace and the bot.
 * Browser-safe: no database. Commands follow the RCE community server docs:
 *   kit add "Kit" "shortname" amount condition Main|Belt|Wear
 *   kit delete "Kit" · kit list · kit info "Kit" · kit givetoplayer "Kit" "Gamertag"
 */

import { getItem, isWearable } from "./items";

export type KitContainer = "Wear" | "Main" | "Belt";

/** 7 gear, 24 inventory and 6 belt slots, like the console inventory. */
export const KIT_SLOTS: { container: KitContainer; count: number; label: string }[] = [
  { container: "Wear", count: 7, label: "Gear" },
  { container: "Main", count: 24, label: "Inventory" },
  { container: "Belt", count: 6, label: "Belt" },
];
export const KIT_SLOT_COUNT = KIT_SLOTS.reduce((n, s) => n + s.count, 0);
export const MAX_KITS_PER_SERVER = 128;

export interface KitItem {
  shortname: string;
  amount: number;
  /** 0 to 1. */
  condition: number;
  container: KitContainer;
  /** Slot number inside its container (0-based). */
  slot: number;
  /** Console skin catalogue id, if picked. Only applied for players who own the skin. */
  skinId?: number | null;
}

export interface Kit {
  name: string;
  items: KitItem[];
}

const NAME_BAD = /["\\;\u0000-\u001f\u007f]/;
/** Rust shortnames are lowercase with dots; a few have one space (military flamethrower). */
export const SHORTNAME = /^[a-z0-9](?:[a-z0-9._-]| (?=[a-z0-9])){0,47}$/;

export function checkKitName(name: string): string | null {
  const n = name.trim();
  if (n.length < 1 || n.length > 48) return "Kit names are 1 to 48 characters.";
  if (NAME_BAD.test(n)) return 'Kit names can\'t contain quotes, \\ or ;.';
  return null;
}

/** Problems with a kit before its commands are made, or null. */
export function checkKit(
  kit: Kit,
  known?: (shortname: string) => boolean,
  wearable: (shortname: string) => boolean = isWearable,
): string | null {
  const bad = checkKitName(kit.name);
  if (bad) return bad;
  if (!kit.items.length) return "Add at least one item.";
  const seen = new Set<string>();
  for (const it of kit.items) {
    if (!SHORTNAME.test(it.shortname)) return `"${it.shortname}" isn't an item.`;
    if (known && !known(it.shortname)) return `"${it.shortname}" isn't on the Rust Console item list.`;
    if (it.container === "Wear" && !wearable(it.shortname)) return `${itemName(it.shortname)} can't be worn, so it can't go in a Wear slot.`;
    if (!Number.isInteger(it.amount) || it.amount < 1 || it.amount > 99_999) return "Amounts are whole numbers from 1 to 99,999.";
    if (!(it.condition >= 0 && it.condition <= 1)) return "Condition is from 0 to 1.";
    const max = KIT_SLOTS.find((s) => s.container === it.container)?.count ?? 0;
    if (!Number.isInteger(it.slot) || it.slot < 0 || it.slot >= max) return "An item is in a slot that doesn't exist.";
    const key = `${it.container}:${it.slot}`;
    if (seen.has(key)) return "Two items are in the same slot.";
    seen.add(key);
  }
  return null;
}

const itemName = (shortname: string) => getItem(shortname)?.name ?? shortname;
const q = (s: string) => `"${s.replace(/["\\\r\n;]/g, "")}"`;
const cond = (c: number) => String(Math.round(Math.min(1, Math.max(0, c)) * 1000) / 1000);

/**
 * The console commands that make this kit: delete the old one, then add each item in slot order.
 * `withSkins` appends the skin id to `kit add`; the docs don't list that argument, so it stays off
 * until it is checked on a live server.
 */
export function kitCommands(kit: Kit, opts: { replace?: boolean; withSkins?: boolean } = {}): string[] {
  const order: Record<KitContainer, number> = { Wear: 0, Main: 1, Belt: 2 };
  const items = [...kit.items].sort((a, b) => order[a.container] - order[b.container] || a.slot - b.slot);
  const name = q(kit.name.trim());
  const out = opts.replace === false ? [] : [`kit delete ${name}`];
  for (const it of items) {
    const skin = opts.withSkins && it.skinId ? ` "${it.skinId}"` : "";
    out.push(`kit add ${name} ${q(it.shortname)} "${it.amount}" "${cond(it.condition)}" "${it.container}"${skin}`);
  }
  return out;
}

export const giveKitToPlayerCommand = (kitName: string, gamertag: string) => `kit givetoplayer ${q(kitName)} ${q(gamertag)}`;

// ---------- share links (?kit=) ----------

/** Compact JSON → base64url. Works in the browser and in Node. */
export function encodeKit(kit: Kit): string {
  const compact = { n: kit.name, i: kit.items.map((it) => [it.shortname, it.amount, it.condition, it.container[0], it.slot, it.skinId ?? 0]) };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeKit(code: string): Kit | null {
  try {
    if (code.length > 8000) return null;
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as { n?: unknown; i?: unknown };
    if (typeof raw.n !== "string" || !Array.isArray(raw.i)) return null;
    const C: Record<string, KitContainer> = { W: "Wear", M: "Main", B: "Belt" };
    const items: KitItem[] = [];
    for (const r of raw.i.slice(0, KIT_SLOT_COUNT)) {
      if (!Array.isArray(r)) continue;
      const [shortname, amount, condition, c, slot, skinId] = r as [unknown, unknown, unknown, unknown, unknown, unknown];
      const container = C[String(c)];
      if (typeof shortname !== "string" || !container) continue;
      items.push({ shortname, amount: Number(amount), condition: Number(condition), container, slot: Number(slot), skinId: Number(skinId) || null });
    }
    const kit = { name: raw.n.slice(0, 48), items };
    return kit;
  } catch {
    return null;
  }
}

// ---------- reading kits from a server ----------

/**
 * Kit names from `kit list` output. The docs don't show the format, so this accepts the shapes
 * console logs usually use: one name per line, optionally numbered, quoted, or comma separated
 * after a "Kits:" heading. Checked again once KOBA's test server is live.
 */
export function parseKitList(output: string): string[] {
  const names = new Set<string>();
  const text = output.replace(/\r/g, "");
  for (let line of text.split("\n")) {
    line = line.trim();
    if (!line) continue;
    if (/^(kits?|available kits|kit list)\s*[:(]/i.test(line)) {
      const rest = line.replace(/^[^:]*:\s*/, "");
      if (rest) for (const part of rest.split(",")) add(part);
      continue;
    }
    if (/^(there are|no kits|total|\[?kit\]? ?list)/i.test(line)) continue;
    add(line);
  }
  function add(raw: string) {
    let s = raw.trim().replace(/^[-*•]\s*/, "").replace(/^\d+[.):]\s*/, "").replace(/^\[\d+\]\s*/, "");
    s = s.replace(/\s*[-–(].*?(items?|groups?).*$/i, "").trim();
    const quoted = /^"([^"]+)"/.exec(s);
    if (quoted) s = quoted[1]!;
    if (s && !checkKitName(s) && s.length <= 48) names.add(s);
  }
  return [...names];
}

/**
 * Items from `kit info "Kit"` output. Each line that names a known item gives one item; amount,
 * condition and container are read when present. Lines without a known shortname are skipped.
 */
export function parseKitInfo(output: string, isItem: (shortname: string) => boolean): { items: KitItem[]; unknown: string[] } {
  const items: KitItem[] = [];
  const unknown: string[] = [];
  const used: Record<KitContainer, number> = { Wear: 0, Main: 0, Belt: 0 };
  for (const raw of output.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const tokens = line.match(/[a-z0-9][a-z0-9._-]*/gi) ?? [];
    const shortname = tokens.map((t) => t.toLowerCase()).find((t) => t.includes(".") && isItem(t)) ?? tokens.map((t) => t.toLowerCase()).find((t) => isItem(t));
    if (!shortname) {
      const guess = tokens.find((t) => /^[a-z]+\.[a-z0-9._-]+$/i.test(t));
      if (guess) unknown.push(guess);
      continue;
    }
    const container = (/\b(wear|belt|main)\b/i.exec(line)?.[1]?.toLowerCase() ?? "main") as "wear" | "belt" | "main";
    // Something that can't be worn never lands in Wear, whatever the server listed.
    const c: KitContainer = container === "wear" && isWearable(shortname) ? "Wear" : container === "belt" ? "Belt" : "Main";
    const rest = line.slice(line.toLowerCase().indexOf(shortname) + shortname.length);
    const amount = Number(/(?:x|amount[:=]?\s*|qty[:=]?\s*|\s)(\d{1,5})\b/i.exec(rest)?.[1] ?? "1");
    const condition = Number(/(?:condition|cond)[:=]?\s*(0(?:\.\d+)?|1(?:\.0+)?)/i.exec(rest)?.[1] ?? /\b(0\.\d+|1\.0+)\b/.exec(rest)?.[1] ?? "1");
    const max = KIT_SLOTS.find((s) => s.container === c)!.count;
    if (used[c] >= max) continue;
    items.push({ shortname, amount: Math.max(1, Math.min(99_999, amount || 1)), condition: Math.min(1, Math.max(0, condition)), container: c, slot: used[c]++ });
  }
  return { items, unknown: [...new Set(unknown)] };
}

/** Same rules the old KOBAbot used: only kit commands pass the no-login RCON link. */
const NAME = String.raw`"[^"\\;\u0000-\u001f\u007f]{1,48}"`;
const SN = String.raw`(?:"?[a-z0-9][a-z0-9._-]{0,47}"?|"[a-z0-9][a-z0-9._ -]{0,46}[a-z0-9]")`;
const NUM = String.raw`"?\d{1,5}"?`;
const COND = String.raw`"?(?:0(?:\.\d{1,3})?|1(?:\.0{1,3})?)"?`;
const CONT = String.raw`"?(?:Main|Belt|Wear)"?`;
const KIT_COMMANDS = [
  new RegExp(String.raw`^kit list$`),
  new RegExp(String.raw`^kit (?:info|delete) ${NAME}$`),
  new RegExp(String.raw`^kit add ${NAME} ${SN}(?: ${NUM}(?: ${COND}(?: ${CONT}(?: "?\d{1,12}"?)?)?)?)?$`),
  new RegExp(String.raw`^kit remove ${NAME} ${NUM}$`),
  new RegExp(String.raw`^kit edit ${NAME} (?:changename|addgroup|removegroup) ${NAME}$`),
];

export function isKitCommand(command: unknown): boolean {
  const text = String(command ?? "");
  return text.length <= 300 && KIT_COMMANDS.some((p) => p.test(text));
}

/** The items to feature on a kit's cover: weapons first, then armour, then the rest. */
export function featuredItems<T extends { shortname: string; amount?: number }>(items: T[], category: (s: string) => string | undefined): T[] {
  const rank = (s: string) => {
    const c = category(s) ?? "";
    return c === "weapons" ? 0 : c === "attire" ? 1 : c === "tools" ? 2 : c === "medical" ? 3 : c === "ammo" ? 5 : 4;
  };
  return [...items].sort((a, b) => rank(a.shortname) - rank(b.shortname));
}
