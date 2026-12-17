import Link from "next/link";
import { UNRESOLVED, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, PageHeader } from "@/components/Form";
import { timeAgo } from "@/lib/format";
import { dismissDeliveryAction, resendDeliveryAction } from "./actions";

export const metadata = { title: "Delivery log" };

const STATUS: Record<string, { label: string; cls: string; hint: string }> = {
  sending: { label: "Sending", cls: "bg-yellow-700", hint: "Being sent now." },
  confirmed: { label: "Confirmed", cls: "bg-green-800", hint: "The console said it was given." },
  failed: { label: "Failed", cls: "bg-koba-red", hint: "The console refused it (player offline, kit missing...)." },
  unconfirmed: { label: "Unconfirmed", cls: "bg-yellow-700", hint: "No clear answer from the console. Check in game before resending, or the player could get it twice." },
  error: { label: "No connection", cls: "bg-koba-red", hint: "The console couldn't be reached." },
  dismissed: { label: "Handled", cls: "bg-neutral-800 text-muted", hint: "Resent or marked handled by staff." },
};
const FILTERS = [
  { id: "open", label: "Needs a look" },
  { id: "all", label: "All" },
  { id: "confirmed", label: "Confirmed" },
] as const;

export default async function Deliveries({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ show?: string; saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const show = FILTERS.some((f) => f.id === q.show) ? q.show! : "open";
  const where = { guildId, ...(show === "open" ? { status: { in: UNRESOLVED } } : show === "confirmed" ? { status: "confirmed" } : {}) };
  const [rows, open, servers] = await Promise.all([
    prisma.deliveryLog.findMany({ where, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.deliveryLog.count({ where: { guildId, status: { in: UNRESOLVED } } }),
    prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true } }),
  ]);
  const serverName = new Map(servers.map((s) => [s.id, s.name]));
  return (
    <>
      <PageHeader title="Delivery log" subtitle="Every item and kit KOBAbot gives in game: shop, binds, events, automations and staff gives, with what the console answered." />
      {q.error ? <p className="card mb-3 border-koba-red text-sm">{q.error}</p> : null}
      {q.saved ? <p className="card mb-3 text-sm">{q.saved === "resent" ? "Sent again. The new try is at the top." : "Marked handled."}</p> : null}
      <div className="mb-3 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={`/dashboard/${guildId}/deliveries?show=${f.id}`}
            className={`inline-flex min-h-10 items-center rounded-full border px-3 text-sm ${show === f.id ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`}
          >
            {f.label}
            {f.id === "open" ? ` · ${open}` : ""}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? <Empty>{show === "open" ? "Nothing needs a look." : "No deliveries yet."}</Empty> : null}
      <ul className="space-y-2">
        {rows.map((r) => {
          const st = STATUS[r.status] ?? STATUS.unconfirmed!;
          const actionable = UNRESOLVED.includes(r.status) && r.status !== "sending";
          return (
            <li key={r.id} className="card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {r.gamertag} · {r.kind === "kit" ? "kit" : "item"}
                  </p>
                  <p className="truncate font-mono text-xs text-soft">{r.command}</p>
                  <p className="text-xs text-muted">
                    {serverName.get(r.serverId) ?? "deleted server"} · {timeAgo(r.createdAt)}
                    {r.reply ? ` · console: ${r.reply}` : ""}
                  </p>
                  {actionable ? <p className="mt-1 text-xs text-soft">{st.hint}</p> : null}
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${st.cls}`}>{st.label}</span>
              </div>
              {actionable ? (
                <div className="mt-3 flex gap-2">
                  <form action={resendDeliveryAction.bind(null, guildId, r.id)} className="flex-1">
                    <button className="btn-ghost w-full text-sm">Resend</button>
                  </form>
                  <form action={dismissDeliveryAction.bind(null, guildId, r.id)} className="flex-1">
                    <button className="btn-ghost w-full text-sm">Mark handled</button>
                  </form>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
