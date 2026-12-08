import "server-only";
import { createKitRcon } from "@kobabot/core";

/** One shared set of temporary no-login RCON connections for this web process. */
const g = globalThis as unknown as { kobaKitRcon?: ReturnType<typeof createKitRcon> };
export const kitRcon = (g.kobaKitRcon ??= createKitRcon({ allowPrivate: process.env.KIT_RCON_ALLOW_PRIVATE === "true" }));

/**
 * The visitor's address. Each proxy in front of the app (Caddy: 1) appends the address it saw to
 * X-Forwarded-For, so the real one is counted from the right; entries further left came from the
 * visitor and can be faked, which would dodge rate limits.
 */
export function clientIp(headers: Headers): string {
  const hops = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS ?? 1) || 1);
  const list = (headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return list[list.length - hops] ?? list[0] ?? headers.get("x-real-ip") ?? "0.0.0.0";
}
