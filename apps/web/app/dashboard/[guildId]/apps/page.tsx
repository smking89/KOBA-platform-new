import { grantsForGuild } from "@kobabot/core";
import { API_SCOPES } from "@kobabot/core/developer-catalog";
import { ConfirmButton } from "@/components/ConfirmButton";
import { PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { devUrl } from "@/lib/dev-url";
import { requireGuild } from "@/lib/session";
import { decideGrantAction } from "./actions";

export const metadata = { title: "Connected apps" };

const STATUS: Record<string, string> = { pending: "Waiting for you", approved: "Approved", denied: "Denied", revoked: "Revoked" };

export default async function ConnectedApps({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { guildId } = await params;
  const { saved } = await searchParams;
  await requireGuild(guildId);
  const grants = await grantsForGuild(guildId);
  return (
    <>
      <PageHeader title="Connected apps" subtitle="Apps made by other developers that want to change your server or get its events. Nothing happens until you approve, and you can revoke any time." />
      {saved ? <p className="card mb-3 flex items-center gap-2 text-sm"><Icon name="check" size={18} /> {STATUS[saved] ?? "Saved"}.</p> : null}
      {grants.length ? (
        <ul className="space-y-3">
          {grants.map((g) => (
            <li key={g.id} className="card space-y-2">
              <p className="flex flex-wrap items-center gap-2">
                <b className="font-display text-lg">{g.app.name}</b>
                <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${g.status === "approved" ? "border-[#3ddc84] text-[#3ddc84]" : g.status === "pending" ? "border-koba-gold text-koba-gold" : "border-line text-soft"}`}>{STATUS[g.status]}</span>
                {g.app.status === "suspended" ? <span className="text-xs text-koba-red">Suspended by KOBA staff</span> : null}
              </p>
              {g.app.description ? <p className="text-sm text-soft">{g.app.description}</p> : null}
              {g.app.website ? <a href={g.app.website} rel="noopener noreferrer nofollow" target="_blank" className="text-xs text-koba-gold underline">{g.app.website}</a> : null}
              <ul className="space-y-1 text-sm">
                {g.scopes.map((sc) => (
                  <li key={sc} className="flex items-start gap-2">
                    <Icon name="check" size={16} className="mt-0.5 text-white" />
                    {API_SCOPES.find((x) => x.id === sc)?.ownerHint ?? sc}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                {g.status !== "approved" ? (
                  <form action={decideGrantAction.bind(null, guildId, g.id, "approved")}>
                    <button className="btn-primary min-h-10 px-4 text-sm">Approve</button>
                  </form>
                ) : (
                  <form action={decideGrantAction.bind(null, guildId, g.id, "revoked")}>
                    <ConfirmButton className="btn-ghost min-h-10 px-4 text-sm" message={`Revoke ${g.app.name}? It stops getting events and can't change your server.`}>Revoke</ConfirmButton>
                  </form>
                )}
                {g.status === "pending" ? (
                  <form action={decideGrantAction.bind(null, guildId, g.id, "denied")}>
                    <button className="btn-ghost min-h-10 px-4 text-sm">Deny</button>
                  </form>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card text-center text-sm text-muted">
          No apps have asked yet. Developers build them at <a href={devUrl("/")} className="text-koba-gold underline">KOBA Developers</a>.
        </div>
      )}
    </>
  );
}
