#!/usr/bin/env node
// Downloads one picture per console item into apps/web/public/items/<shortname>.png,
// so the dashboard and bot can serve their own copies instead of hotlinking a CDN.
// Usage: pnpm items:images [sourceBase]   (default source: https://rustlabs.com/img/items180)
// Then set NEXT_PUBLIC_ITEM_IMAGE_BASE=/items.
// The pictures are Facepunch's game art: they are not committed to the repo (see .gitignore).
import { mkdir, writeFile, access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = (process.argv[2] || "https://rustlabs.com/img/items180").replace(/\/+$/, "");
const outDir = path.join(root, "apps/web/public/items");
const { items } = JSON.parse(await readFile(path.join(root, "packages/core/data/rce-items.json"), "utf8"));

await mkdir(outDir, { recursive: true });
let saved = 0, skipped = 0;
const missing = [];
const queue = [...items];
async function worker() {
  for (let item = queue.shift(); item; item = queue.shift()) {
    const file = path.join(outDir, `${item.shortname}.png`);
    try { await access(file); skipped++; continue; } catch {}
    try {
      const res = await fetch(`${source}/${encodeURIComponent(item.shortname)}.png`);
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !type.startsWith("image/")) { missing.push(item.shortname); continue; }
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
      saved++;
    } catch { missing.push(item.shortname); }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(`Saved ${saved}, already had ${skipped}, missing ${missing.length} of ${items.length}.`);
if (missing.length) console.log(`Missing (these show the category icon): ${missing.join(", ")}`);
