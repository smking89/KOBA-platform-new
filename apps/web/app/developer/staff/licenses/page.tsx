import { notFound } from "next/navigation";
import { isDevStaff, licenseActive, prisma } from "@kobabot/core";
import { DevShell, Pill, Section } from "@/components/dev/DevShell";
import { Select } from "@/components/Select";
import { requireDevSession } from "@/lib/dev-session";
import { createLicensesAction, revokeLicenseAction } from "../actions";

export const metadata = { title: "License keys" };

/** KOBA staff only (STAFF_USER_IDS): make and revoke KOBAbot Pro/Max license keys. */
export default async function Licenses({ searchParams }: { searchParams: Promise<{ q?: string; error?: string; saved?: string; made?: string }> }) {
  const s = await requireDevSession("/staff/licenses");
  if (!isDevStaff(s.userId)) notFound();
  const { q, error, saved, made } = await searchParams;
  const term = q?.trim();
  const keys = await prisma.license.findMany({
    where: term ? { OR: [{ key: { contains: term.toUpperCase() } }, { ownerId: term }, { guildId: term }, { note: { contains: term, mode: "insensitive" } }] } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <DevShell active="/apps" title="License keys" intro="Make KOBAbot Pro or Max keys. Server owners activate a key with /server license in Discord; it then belongs to their Discord account.">
      {error ? <p role="alert" className="card mb-3 text-sm">{error}</p> : null}
      {saved ? <p className="card mb-3 text-sm">Saved.</p> : null}
      {made ? (
        <div className="card mb-3 space-y-1 text-sm">
          <p className="font-bold">New keys (copy them now):</p>
          {made.split(",").map((k) => (
            <p key={k} className="font-mono">{k}</p>
          ))}
        </div>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-3">
          <form className="card flex gap-2">
            <input name="q" defaultValue={term} placeholder="Key, owner id, server id or note" className="field flex-1" aria-label="Search keys" />
            <button className="btn-ghost min-h-10 px-4 text-sm">Search</button>
          </form>
          {keys.map((l) => (
            <article key={l.id} className="card flex flex-wrap items-center gap-2 text-sm">
              <b className="font-mono text-white">{l.key}</b>
              <Pill tone={licenseActive(l) ? "green" : "plain"}>{l.revokedAt ? "revoked" : !licenseActive(l) ? "expired" : l.ownerId ? "in use" : "unused"}</Pill>
              <span className="min-w-0 flex-1 text-xs text-muted">
                {l.tier === "max" ? "Max" : "Pro"} · {l.days ? `${l.days} days` : "lifetime"}
                {l.ownerId ? ` · owner ${l.ownerId}` : ""}
                {l.guildId ? ` · server ${l.guildId}` : ""}
                {l.expiresAt ? ` · ends ${l.expiresAt.toISOString().slice(0, 10)}` : ""}
                {l.note ? ` · ${l.note}` : ""}
              </span>
              {!l.revokedAt ? (
                <form action={revokeLicenseAction.bind(null, l.key)}>
                  <button className="btn-ghost min-h-10 px-4 text-sm">Revoke</button>
                </form>
              ) : null}
            </article>
          ))}
        </div>
        <Section title="Make keys">
          <form action={createLicensesAction} className="space-y-3 text-sm">
            <label className="block space-y-1">
              <span>Plan</span>
              <Select name="tier" defaultValue="pro" className="field">
                <option value="pro">Pro</option>
                <option value="max">Max</option>
              </Select>
            </label>
            <label className="block space-y-1">
              <span>Days (empty = lifetime)</span>
              <input name="days" type="number" min={1} max={3650} className="field" />
            </label>
            <label className="block space-y-1">
              <span>How many</span>
              <input name="count" type="number" min={1} max={50} defaultValue={1} className="field" />
            </label>
            <label className="block space-y-1">
              <span>Note (who it's for)</span>
              <input name="note" maxLength={200} className="field" />
            </label>
            <button className="btn-primary min-h-10 w-full px-4">Make keys</button>
          </form>
        </Section>
      </div>
    </DevShell>
  );
}
