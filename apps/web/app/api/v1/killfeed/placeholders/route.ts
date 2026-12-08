import { CONDITIONS, PLACEHOLDERS } from "@kobabot/core/killfeed-template";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

export const GET = v1("/v1/killfeed/placeholders", "catalog:read", async () =>
  json({ placeholders: PLACEHOLDERS.map((p) => ({ key: `{${p.key}}`, group: p.group, hint: p.hint, sample: p.sample })), conditions: CONDITIONS }, { cache: "public, max-age=3600" }),
);
