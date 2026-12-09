import Link from "next/link";
import { cleanBoardType, publicRankings, REGION_LABEL } from "@kobabot/core";
import { EmbedFrame, isClear } from "@/components/embed/EmbedFrame";

export const dynamic = "force-dynamic";
export const metadata = { title: "KOBA rankings" };

const TITLE = { players: "Top players", clans: "Top clans", servers: "Top servers" } as const;
const SCORE = { players: "KOBA Score", clans: "Clan score", servers: "Rating" } as const;

/** Rankings widget: ?type=players|clans|servers, ?limit=5-25, ?region= (clans), ?bg=clear for overlays. */
export default async function EmbedRankings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const type = cleanBoardType(q.type);
  const limit = Math.min(25, Math.max(5, Number.parseInt(q.limit ?? "10", 10) || 10));
  const region = type === "clans" && q.region && REGION_LABEL[q.region] ? q.region : undefined;
  const rows = await publicRankings(type, limit, region);
  const web = (process.env.WEB_URL ?? "").replace(/\/$/, "");
  return (
    <EmbedFrame
      clear={isClear(q.bg)}
      refresh={60}
      credit="KOBA Rankings"
      title={
        <>
          <h1 className="min-w-0 flex-1 truncate font-display text-lg font-bold">{TITLE[type]}{region ? ` · ${REGION_LABEL[region]}` : ""}</h1>
          <span className="text-xs font-bold tracking-wide text-koba-gold uppercase">{SCORE[type]}</span>
        </>
      }
    >
      {rows.length ? (
        <ol className="divide-y divide-white/8 overflow-hidden rounded-2xl border border-line bg-surface/70">
          {rows.map((r) => (
            <li key={`${r.place}-${r.name}`} className="flex items-center gap-3 px-3 py-2.5">
              <span className={`w-7 shrink-0 text-center font-display text-lg font-bold ${r.place <= 3 ? "text-koba-gold" : "text-soft"}`}>{r.place}</span>
              <span className="min-w-0 flex-1">
                {r.href ? (
                  <Link href={`${web}${r.href}`} target="_blank" rel="noopener" className="block truncate font-semibold text-white hover:underline">{r.name}</Link>
                ) : (
                  <span className="block truncate font-semibold text-white">{r.name}</span>
                )}
                <span className="block truncate text-xs text-soft">{r.sub}</span>
              </span>
              <span className="shrink-0 font-display font-bold tabular-nums">{r.score.toLocaleString("en-US")}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="card text-sm text-soft">Nobody is ranked here yet. Scores come from ranked fights on KOBA servers.</p>
      )}
    </EmbedFrame>
  );
}
