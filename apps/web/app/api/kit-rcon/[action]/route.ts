import { NextResponse, type NextRequest } from "next/server";
import { KitRconError } from "@kobabot/core";
import { clientIp, kitRcon } from "@/lib/kit-rcon";

export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const ip = clientIp(req.headers);
  const raw = await req.text();
  if (raw.length > 4000) return NextResponse.json({ error: "Too much data." }, { status: 413 });
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  try {
    if (action === "connect") return NextResponse.json(await kitRcon.connect({ host: body.host, port: body.port, password: body.password }, ip));
    if (action === "command") return NextResponse.json(await kitRcon.command(body.token, body.command, ip));
    if (action === "disconnect") return NextResponse.json({ closed: kitRcon.disconnect(body.token, ip) });
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  } catch (e) {
    if (e instanceof KitRconError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("kit-rcon:", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
