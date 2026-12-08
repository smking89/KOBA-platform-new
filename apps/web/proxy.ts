import { type NextRequest, NextResponse } from "next/server";

/*
 * developer.koba.games is served by this same app:
 *   developer host  /v1/...       -> /api/v1/...      (the public API)
 *                   /oauth/token  -> /api/oauth/token
 *                   /anything     -> /developer/anything (portal pages)
 *   main host       /developer/... -> redirect to the developer host
 * Without DEVELOPER_URL (local dev) the portal lives at /developer and the API at /api/v1.
 */
export function proxy(req: NextRequest) {
  const dev = process.env.DEVELOPER_URL;
  if (!dev) return NextResponse.next();
  const devHost = new URL(dev).host;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const { pathname, search } = req.nextUrl;

  if (host === devHost) {
    if (pathname.startsWith("/api/")) return NextResponse.next();
    if (pathname === "/developer" || pathname.startsWith("/developer/")) return NextResponse.redirect(new URL(pathname.slice("/developer".length) + search || "/", dev), 308);
    const to = req.nextUrl.clone();
    if (pathname.startsWith("/v1/")) to.pathname = `/api${pathname}`;
    else if (pathname === "/oauth/token") to.pathname = "/api/oauth/token";
    else to.pathname = `/developer${pathname === "/" ? "" : pathname}`;
    return NextResponse.rewrite(to);
  }
  if (pathname === "/developer" || pathname.startsWith("/developer/")) {
    return NextResponse.redirect(new URL((pathname.slice("/developer".length) || "/") + search, dev), 308);
  }
  return NextResponse.next();
}

export const config = {
  // Not for Next's own files or anything with a file extension (icons, images).
  matcher: ["/((?!_next/|.*\\.[\\w]+$).*)"],
};
