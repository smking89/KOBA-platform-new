import "server-only";
import type { NextRequest } from "next/server";
import { ApiError } from "@kobabot/core";

/** The site's address, for full avatar links in API answers. */
export const siteBase = () => process.env.WEB_URL ?? "https://koba.games";

/** A JSON body ({} when there is none), or 400. */
export async function body(req: NextRequest): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    const b = JSON.parse(text);
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Record<string, unknown>;
  } catch {}
  throw new ApiError(400, "bad_body", "Send a JSON object body.");
}
