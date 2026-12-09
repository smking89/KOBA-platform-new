import { NextResponse, type NextRequest } from "next/server";
import { consoleLinesAfter, prisma } from "@kobabot/core";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/** New console lines for the dashboard's live console. Only for people who manage that Discord server. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ serverId: string }> }) {
  const { serverId } = await params;
  const session = await getSession();
  const server = await prisma.gameServer.findUnique({ where: { id: serverId }, select: { guildId: true } });
  if (!session || !server || !session.guildIds.includes(server.guildId)) return NextResponse.json({ error: "not allowed" }, { status: 403 });
  const after = Number(req.nextUrl.searchParams.get("after")) || 0;
  const rows = await consoleLinesAfter(serverId, after);
  return NextResponse.json({ lines: rows.map((r) => ({ id: r.id, type: r.type, text: r.text, at: r.createdAt.getTime() })) }, { headers: { "cache-control": "no-store" } });
}
