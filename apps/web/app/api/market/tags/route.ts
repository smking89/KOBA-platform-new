import { NextResponse, type NextRequest } from "next/server";
import { suggestTags } from "@kobabot/core";
import { getSession } from "@/lib/session";

/** Tag suggestions for sellers writing a listing. */
export async function GET(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ tags: [] }, { status: 401 });
  return NextResponse.json({ tags: await suggestTags(req.nextUrl.searchParams.get("q") ?? "") });
}
