import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Client } from "discord.js";

/**
 * KOBAbot's own icons in Discord. They are SVG icons rendered to PNG (see
 * scripts/build-discord-emojis.mjs) and uploaded once as application emojis, so the bot
 * can use them in every server without the server owner adding anything.
 */
export const ICON_NAMES = [
  "shop", "balance", "daily", "bag", "link", "lfg", "top", "staff", "give", "take", "item", "refund",
  "kick", "ban", "mute", "setup", "template", "backup", "check", "cross", "server", "dashboard", "say",
  "post", "warning", "weapons", "ammo", "attire", "construction", "deployables", "tools", "medical",
  "food", "resources", "components", "electrical", "traps", "misc", "player", "clock", "games", "duel", "coinflip", "heads", "tails",
  "dice", "slots", "cards", "hit", "stand", "double", "wheel", "roulette", "plinko",
  "crash", "mines", "gem", "scratch", "tower", "minefield", "defuse", "range", "lootbox", "itemspin", "ticket",
  "jackpot", "raffle", "trivia", "heist", "lastcard", "cashout",
] as const;
export type IconName = (typeof ICON_NAMES)[number];

const ids = new Map<string, { id: string; name: string }>();
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets/emojis");

/**
 * Uploads icons the application doesn't have yet. Each emoji's name carries a short hash of
 * its picture (kb_traps_1a2b3c), so a redrawn icon is uploaded again and the old one removed.
 */
export async function syncIcons(client: Client<true>) {
  try {
    const existing = await client.application.emojis.fetch();
    const files = (await readdir(dir)).filter((f) => f.startsWith("kb_") && f.endsWith(".png"));
    for (const file of files) {
      const key = file.slice(3, -4);
      const png = await readFile(path.join(dir, file));
      const name = `kb_${key}_${createHash("sha1").update(png).digest("hex").slice(0, 6)}`;
      let emoji = existing.find((e) => e.name === name);
      if (!emoji) {
        for (const old of existing.filter((e) => e.name === `kb_${key}` || !!e.name?.match(new RegExp(`^kb_${key}_[0-9a-f]{6}$`))).values()) {
          await old.delete().catch(() => {});
        }
        emoji = await client.application.emojis.create({ attachment: png, name });
      }
      ids.set(key, { id: emoji.id, name });
    }
    console.log(`Icons ready: ${ids.size}`);
  } catch (e) {
    // Panels still work without icons; they just show labels only.
    console.warn("Could not sync icons", e);
  }
}

/** For buttons and select options. Undefined until icons are synced. */
export function icon(name: IconName): { id: string; name: string } | undefined {
  return ids.get(name);
}

/** For embed text: the icon as inline markup, or nothing. */
export function iconText(name: IconName): string {
  const e = ids.get(name);
  return e ? `<:${e.name}:${e.id}> ` : "";
}
