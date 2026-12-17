import Link from "next/link";
import { type QrKind, cleanQrDesign, prisma, qrKind, qrScanHistory } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { ConfirmButton } from "@/components/ConfirmButton";
import { QrStudio } from "@/components/qr/QrStudio";
import { QrPreview } from "@/components/qr/QrPreview";
import { deleteQr, repeatQrInGame, saveQr, sendQrToGame, toggleQr } from "./actions";

export const metadata = { title: "QR codes" };

type Q = { saved?: string; error?: string; edit?: string; new?: string; sent?: string; repeating?: string };

export default async function QrCodes({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<Q> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const base = `${(process.env.WEB_URL ?? "").replace(/\/$/, "")}/q/`;
  const [codes, servers] = await Promise.all([
    prisma.qrCode.findMany({ where: { guildId }, orderBy: { createdAt: "desc" } }),
    prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const history = new Map(await Promise.all(codes.map(async (c) => [c.id, await qrScanHistory(c.id)] as const)));
  const editing = q.edit ? codes.find((c) => c.id === q.edit) : undefined;
  const designing = !!editing || q.new === "1";
  const path = `/dashboard/${guildId}/qr`;

  return (
    <>
      <PageHeader
        title="QR codes"
        subtitle="Tracked codes for posters, Discord and in game. Change where one points any time; the printed code keeps working."
        action={
          designing ? null : (
            <Link href={`${path}?new=1`} className="btn-primary">
              <Icon name="plus" size={18} /> New QR code
            </Link>
          )
        }
      />
      {q.error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
        </p>
      ) : null}
      {q.saved || q.sent || q.repeating ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" />
          {q.sent ? "Sent to game chat." : q.repeating ? (
            <>
              Added to <Link href={`/dashboard/${guildId}/broadcasts`} className="font-semibold underline">Broadcasts</Link>. It repeats on its timer.
            </>
          ) : "Saved."}
        </p>
      ) : null}

      {designing ? (
        <section className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold title-shadow">{editing ? `Edit ${editing.name}` : "New QR code"}</h2>
            <Link href={path} className="btn-ghost min-h-10 text-sm">Cancel</Link>
          </div>
          <QrStudio
            mode="guild"
            shortBase={base}
            saveAction={saveQr.bind(null, guildId)}
            editing={editing ? { id: editing.id, slug: editing.slug, name: editing.name, kind: editing.kind as QrKind, content: editing.content as Record<string, string>, design: cleanQrDesign(editing.design), logoImage: editing.logoImage } : undefined}
          />
        </section>
      ) : null}

      {!designing && codes.length === 0 ? <Empty>No QR codes yet. Make one for your Discord invite, store or a wipe coupon.</Empty> : null}
      <ul className="grid gap-4 md:grid-cols-2">
        {codes.map((c) => {
          const days = history.get(c.id) ?? [];
          const peak = Math.max(1, ...days.map((d) => d.count));
          const week = days.slice(-7).reduce((s, d) => s + d.count, 0);
          const content = c.content as Record<string, string>;
          return (
            <li key={c.id} className="card space-y-3">
              <div className="flex gap-3">
                <div className="w-32 shrink-0">
                  <QrPreview payload={`${base}${c.slug}`} design={cleanQrDesign(c.design)} logoImage={c.logoImage} fileName={c.name.replace(/[^\w-]+/g, "-").toLowerCase() || "koba-qr"} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-display text-lg font-bold">{c.name}</p>
                  <p className="text-xs text-soft">
                    {qrKind(c.kind)?.title ?? c.kind}
                    {c.enabled ? "" : " · paused"}
                  </p>
                  <p className="truncate text-xs text-muted" title={content.url ?? content.invite ?? content.code}>
                    → {content.url ?? content.invite ?? `Coupon ${content.code ?? ""}`}
                  </p>
                  <p className="break-all font-mono text-xs">{base}{c.slug}</p>
                  <p className="pt-1">
                    <span className="font-display text-2xl font-bold">{c.scans}</span> <span className="text-xs text-soft">scans · {week} this week</span>
                  </p>
                  <div className="flex h-8 items-end gap-0.5" aria-label="Scans per day, last 14 days">
                    {days.map((d) => (
                      <span key={d.day} title={`${d.day}: ${d.count}`} className="flex-1 rounded-sm bg-koba-green/80" style={{ height: `${Math.max(6, (d.count / peak) * 100)}%`, opacity: d.count ? 1 : 0.25 }} />
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`${path}?edit=${c.id}`} className="btn-ghost min-h-10 text-sm">
                  <Icon name="edit" size={16} /> Edit
                </Link>
                <form action={toggleQr.bind(null, guildId, c.id)}>
                  <button className="btn-ghost min-h-10 text-sm">{c.enabled ? "Pause" : "Resume"}</button>
                </form>
                <form action={deleteQr.bind(null, guildId, c.id)}>
                  <ConfirmButton message={`Delete ${c.name}? Printed copies stop working.`} className="btn-ghost min-h-10 text-sm text-koba-red">
                    Delete
                  </ConfirmButton>
                </form>
              </div>
              {servers.length ? (
                <details className="rounded-2xl border border-line p-3">
                  <summary className="cursor-pointer text-sm font-semibold">Show in game</summary>
                  <form action={sendQrToGame.bind(null, guildId, c.id)} className="mt-3 space-y-3">
                    <Field label="Words next to the code" hint="Up to 4 lines, split with |. First two show in gold.">
                      <input name="promo" maxLength={300} defaultValue={content.promo ?? ""} placeholder="FREE VIP+ | CODE FREE | Scan with your phone" className="field" />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                      {servers.map((sv) => (
                        <label key={sv.id} className="cursor-pointer">
                          <input type="checkbox" name="serverIds" value={sv.id} className="peer sr-only" />
                          <span className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:font-bold peer-checked:ring-1 peer-checked:ring-white">{sv.name}</span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted">None picked = every server. Sent as a game chat message.</p>
                    <button className="btn-primary min-h-10 text-sm">Send now</button>
                  </form>
                  <form action={repeatQrInGame.bind(null, guildId, c.id)} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                    <input type="hidden" name="promo" value={content.promo ?? ""} />
                    <label className="text-sm">
                      <span className="font-semibold">Repeat every (minutes)</span>
                      <input name="everyMinutes" type="number" inputMode="numeric" min={5} max={1440} defaultValue={30} className="field mt-1 w-32" />
                    </label>
                    <button className="btn-ghost min-h-11 text-sm">Repeat it</button>
                  </form>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-sm text-soft">
        Need a quick code without tracking? Use the free <Link href="/tools/qr" className="font-semibold text-koba-red underline">QR code maker</Link>.
      </p>
    </>
  );
}
