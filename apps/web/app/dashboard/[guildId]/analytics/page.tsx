import Link from "next/link";
import { TIMEFRAMES, collectAnalytics, formatPrice, getVipSettings, type Delta } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";

export const metadata = { title: "Analytics" };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const n = (v: number) => v.toLocaleString("en-US");

function Change({ d }: { d: Delta }) {
  if (!d.before) return d.now ? <span className="text-xs text-muted">new</span> : null;
  const pct = Math.round(((d.now - d.before) / d.before) * 100);
  if (pct === 0) return <span className="text-xs text-muted">same as before</span>;
  return (
    <span className={`text-xs font-semibold ${pct > 0 ? "text-koba-green" : "text-koba-red"}`}>
      {pct > 0 ? "up" : "down"} {Math.abs(pct)}%
    </span>
  );
}

function Tile({ label, value, d, hint }: { label: string; value: string; d?: Delta; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-[#0d1433] p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="font-display text-2xl font-bold">{value}</p>
      {d ? <Change d={d} /> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </div>
  );
}

export default async function Analytics({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ tf?: string }> }) {
  const { guildId } = await params;
  const { tf } = await searchParams;
  await requireGuild(guildId);
  const [r, vip] = await Promise.all([collectAnalytics(guildId, tf ?? "7d"), getVipSettings(guildId)]);
  const maxPlayers = Math.max(1, ...r.daily.map((d) => d.players));
  const maxHeat = Math.max(0, ...r.heatmap.flat());
  const empty = r.players.now === 0 && r.sessions.now === 0 && r.peakOnline === 0;
  return (
    <>
      <PageHeader title="Analytics" subtitle="How your servers are doing: players, time played, who comes back, busy hours, kills and sales. Times are UTC." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {TIMEFRAMES.map((t) => (
          <Link
            key={t.id}
            href={`/dashboard/${guildId}/analytics?tf=${t.id}`}
            className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${r.timeframe.id === t.id ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`}
          >
            {t.label}
          </Link>
        ))}
        <a href={`/dashboard/${guildId}/analytics/csv?tf=${r.timeframe.id}`} className="btn-ghost ml-auto inline-flex min-h-10 items-center gap-2 text-sm">
          <Icon name="download" size={16} /> CSV
        </a>
      </div>
      {empty ? (
        <p className="card mb-4 text-sm text-soft">
          No player data for this period yet. Numbers fill in as players join your servers (KOBAbot reads join and leave lines and checks each server every 5 minutes).
        </p>
      ) : null}

      {r.insights.length ? (
        <section className="card mb-4 space-y-1">
          <h2 className="font-display text-lg font-bold title-shadow">What stands out</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-soft">
            {r.insights.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Players" value={n(r.players.now)} d={r.players} />
        <Tile label="New players" value={n(r.newPlayers.now)} d={r.newPlayers} />
        <Tile label="Came back" value={`${r.retentionPercent}%`} hint={`${n(r.returning)} returning players`} />
        <Tile label="Peak online" value={n(r.peakOnline)} hint="Busiest single server reading" />
        <Tile label="Sessions" value={n(r.sessions.now)} d={r.sessions} />
        <Tile label="Average session" value={`${r.avgMinutes.now} min`} d={r.avgMinutes} />
        <Tile label="Hours played" value={n(r.hoursPlayed.now)} d={r.hoursPlayed} />
        <Tile label="PvP kills" value={n(r.pvpKills.now)} d={r.pvpKills} />
        <Tile label="Shop sales" value={n(r.shopSales.now)} d={r.shopSales} />
        <Tile label="VIP revenue" value={formatPrice(r.vipRevenueCents.now, vip.currencySign)} d={r.vipRevenueCents} />
        <Tile label="New links" value={n(r.newLinks.now)} d={r.newLinks} />
        <Tile label="Support tickets" value={n(r.tickets.now)} d={r.tickets} />
      </section>

      {r.daily.length > 1 ? (
        <section className="card mb-4 space-y-3">
          <h2 className="font-display text-lg font-bold title-shadow">Players per day</h2>
          <div className="flex h-40 items-end gap-[2px]" role="img" aria-label="Players per day bar chart; the table below has the numbers">
            {r.daily.map((d) => (
              <div key={d.day} className="group relative flex h-full flex-1 items-end" title={`${d.day}: ${d.players} players, ${d.sessions} sessions, ${d.kills} PvP kills`}>
                <div className="w-full rounded-t bg-koba-red" style={{ height: `${Math.max(d.players ? 3 : 0, (d.players / maxPlayers) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs text-muted">
            <span>{r.daily[0]!.day.slice(5)}</span>
            <span>most: {n(maxPlayers)}</span>
            <span>{r.daily[r.daily.length - 1]!.day.slice(5)}</span>
          </div>
        </section>
      ) : null}

      <section className="card mb-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Busy hours</h2>
        <p className="text-xs text-muted">Average players online by day and hour (UTC). Brighter is busier.</p>
        <div className="overflow-x-auto">
          <div className="grid min-w-[560px] gap-[2px]" style={{ gridTemplateColumns: "2.5rem repeat(24, minmax(0, 1fr))" }}>
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="text-center text-[10px] text-muted">
                {h % 3 === 0 ? h : ""}
              </span>
            ))}
            {r.heatmap.map((row, d) => [
              <span key={`l${d}`} className="text-xs text-muted">
                {DAYS[d]}
              </span>,
              ...row.map((v, h) => (
                <span
                  key={`${d}-${h}`}
                  title={`${DAYS[d]} ${String(h).padStart(2, "0")}:00 UTC: ${v} players on average`}
                  className="aspect-square rounded-[3px] border border-line"
                  style={{ backgroundColor: maxHeat ? `rgba(255,255,255,${(0.06 + (v / maxHeat) * 0.9).toFixed(2)})` : undefined }}
                />
              )),
            ])}
          </div>
        </div>
      </section>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Numbers by day</summary>
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1">Day (UTC)</th>
              <th>Players</th>
              <th>Sessions</th>
              <th>PvP kills</th>
            </tr>
          </thead>
          <tbody>
            {r.daily.map((d) => (
              <tr key={d.day} className="border-t border-line">
                <td className="py-1">{d.day}</td>
                <td>{n(d.players)}</td>
                <td>{n(d.sessions)}</td>
                <td>{n(d.kills)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
