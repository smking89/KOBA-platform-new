import { ApiError, klipyConfigured, klipySearch, requireScope } from "@kobabot/core";
import { intParam, json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

/** GIFs and stickers from KLIPY, through KOBA so apps never hold the KLIPY key. */
export const GET = v1("/v1/gifs", "oauth", async ({ req, caller }) => {
  requireScope(caller, "messages");
  if (!klipyConfigured()) throw new ApiError(503, "gifs_off", "GIFs aren't set up yet.");
  const q = req.nextUrl.searchParams;
  const kind = q.get("kind") === "sticker" ? "sticker" : "gif";
  try {
    return json({ ...(await klipySearch(kind, q.get("q") ?? "", caller.user!.id, intParam(q, "page", 1, 1, 20))), poweredBy: "KLIPY" }, { cache: "private, max-age=60" });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(502, "gifs_failed", "GIFs didn't load. Try again.");
  }
});
