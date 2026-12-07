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
  "food", "resources", "components", "electrical", "traps", "misc", "player", "clock",
] as const;
export type IconName = (typeof ICON_NAMES)[number];

const ids = new Map<string, string>();
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../assets/emojis");

/** Uploads any icons the application doesn't have yet. REFRESH_ICONS=1 re-uploads all of them. */
export async function syncIcons(client: Client<true>) {
  try {
    const existing = await client.application.emojis.fetch();
    const refresh = process.env.REFRESH_ICONS === "1";
    const files = (await readdir(dir)).filter((f) => f.startsWith("kb_") && f.endsWith(".png"));
    for (const file of files) {
      const name = file.slice(0, -4);
      let emoji = existing.find((e) => e.name === name);
      if (emoji && refresh) {
        await emoji.delete();
        emoji = undefined;
      }
      if (!emoji) emoji = await client.application.emojis.create({ attachment: await readFile(path.join(dir, file)), name });
      ids.set(name.slice(3), emoji.id);
    }
    console.log(`Icons ready: ${ids.size}`);
  } catch (e) {
    // Panels still work without icons; they just show labels only.
    console.warn("Could not sync icons", e);
  }
}

/** For buttons and select options. Undefined until icons are synced. */
export function icon(name: IconName): { id: string; name: string } | undefined {
  const id = ids.get(name);
  return id ? { id, name: `kb_${name}` } : undefined;
}

/** For embed text: the icon as inline markup, or nothing. */
export function iconText(name: IconName): string {
  const id = ids.get(name);
  return id ? `<:kb_${name}:${id}> ` : "";
}
