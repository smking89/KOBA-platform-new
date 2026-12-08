import { NextResponse } from "next/server";
import { apiBase, devUrl } from "@/lib/dev-url";

/** Moved: the public map API is now /v1/maps/info on KOBA Developers, with a free key. */
export function GET() {
  return NextResponse.json(
    { error: { code: "moved", message: `The map API moved to ${apiBase()}/v1/maps/info. Get a free key at ${new URL(devUrl("/apps"), process.env.WEB_URL ?? "https://koba.games")}.` } },
    { status: 410, headers: { "access-control-allow-origin": "*" } },
  );
}
