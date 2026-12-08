import "server-only";
import { createKitRcon } from "@kobabot/core";

/** One shared set of temporary no-login RCON connections for this web process. */
const g = globalThis as unknown as { kobaKitRcon?: ReturnType<typeof createKitRcon> };
export const kitRcon = (g.kobaKitRcon ??= createKitRcon({ allowPrivate: process.env.KIT_RCON_ALLOW_PRIVATE === "true" }));

/** The visitor's address. Behind the KOBA proxy the first X-Forwarded-For entry is the real one. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "0.0.0.0";
}
