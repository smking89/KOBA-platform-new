#!/usr/bin/env node
// Imports the KOBA skin catalogue from a JSON file: node --import tsx scripts/import-skins.mjs <file.json>
// Staff only. Pictures are not downloaded: they load from SKIN_IMAGE_BASE.
import { readFile } from "node:fs/promises";
import { importSkins, parseSkinCatalog, prisma } from "../src/index.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: import-skins <catalog.json>");
  process.exit(1);
}
const { rows, skipped } = parseSkinCatalog(JSON.parse(await readFile(file, "utf8")));
const n = await importSkins(rows);
console.log(`Imported ${n} skins, skipped ${skipped} rows that were missing an id, item or name.`);
await prisma.$disconnect();
