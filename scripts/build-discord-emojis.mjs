#!/usr/bin/env node
// Builds KOBAbot's Discord icons (application emojis) from Phosphor icons (MIT):
// a plain white solid glyph on a transparent background. No tile or frame behind it.
// Output: apps/bot/assets/emojis/kb_<name>.png. The bot uploads them on start.
// Run: pnpm emojis:build
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { CUSTOM_ICONS } from "./custom-icons.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const assets = path.join(root, "node_modules/@phosphor-icons/core/assets/fill");
const out = path.join(root, "apps/bot/assets/emojis");

/** KOBAbot icon name → Phosphor icon, or "custom:<name>" for our own (scripts/custom-icons.mjs). Keep in step with ICON_NAMES in apps/bot/src/icons.ts. */
const ICONS = {
  shop: "storefront", balance: "coins", daily: "gift", bag: "backpack", link: "link", lfg: "users-three",
  top: "trophy", staff: "shield-check", give: "plus-circle", take: "minus-circle", item: "package",
  refund: "arrow-counter-clockwise", kick: "sign-out", ban: "prohibit", mute: "microphone-slash",
  setup: "wrench", template: "layout", backup: "cloud-arrow-down", check: "check-circle", cross: "x-circle",
  server: "hard-drives", dashboard: "gauge", say: "megaphone", post: "paper-plane-tilt", warning: "warning",
  weapons: "crosshair", ammo: "custom:ammo", attire: "t-shirt", construction: "wall", deployables: "campfire",
  tools: "hammer", medical: "first-aid", food: "fork-knife", resources: "mountains", components: "gear",
  electrical: "lightning", traps: "custom:skull", misc: "package", player: "user-circle", clock: "clock",
  games: "game-controller", duel: "sword", dice: "dice-five", slots: "cherries", cards: "cards", hit: "plus", stand: "hand-palm",
  double: "coins", wheel: "chart-pie-slice", roulette: "poker-chip", plinko: "dots-nine",
  crash: "rocket-launch", mines: "bomb", gem: "diamond", scratch: "hand-pointing", tower: "buildings", minefield: "flag",
  defuse: "scissors", range: "target", lootbox: "treasure-chest", itemspin: "arrows-clockwise", ticket: "ticket",
  jackpot: "crown", raffle: "confetti", trivia: "question", heist: "vault", lastcard: "cards-three", cashout: "hand-coins",
};

await mkdir(out, { recursive: true });
for (const [name, file] of Object.entries(ICONS)) {
  const inner = file.startsWith("custom:")
    ? CUSTOM_ICONS[file.slice(7)].fill
    : (await readFile(path.join(assets, `${file}-fill.svg`), "utf8")).replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="128" height="128">
  <g transform="translate(8 8) scale(0.9375)" fill="#FFFFFF">${inner}</g>
</svg>`;
  const png = new Resvg(badge, { fitTo: { mode: "width", value: 128 } }).render().asPng();
  await writeFile(path.join(out, `kb_${name}.png`), png);
}
// The KOBA coin art (heads = flame coin, tails = K coin) as icons of their own, no red badge.
for (const side of ["heads", "tails"]) {
  const png = await readFile(path.join(root, `apps/bot/assets/games/coin-${side}.png`));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 256 256" width="128" height="128"><image width="256" height="256" href="data:image/png;base64,${png.toString("base64")}"/></svg>`;
  await writeFile(path.join(out, `kb_${side}.png`), new Resvg(svg, { fitTo: { mode: "width", value: 128 } }).render().asPng());
}
console.log(`Built ${Object.keys(ICONS).length + 2} icons in ${path.relative(root, out)}`);
console.log(Object.keys(ICONS).join(","));
