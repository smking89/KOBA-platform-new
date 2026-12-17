import { NextResponse, type NextRequest } from "next/server";
import { analyticsCsv, collectAnalytics } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

/** The analytics report as a CSV download. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = await params;
  await requireGuild(guildId);
  const tf = req.nextUrl.searchParams.get("tf") ?? "7d";
  const report = await collectAnalytics(guildId, tf);
  return new NextResponse(analyticsCsv(report), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="koba-analytics-${report.timeframe.id}-${report.end.toISOString().slice(0, 10)}.csv"` },
  });
}
