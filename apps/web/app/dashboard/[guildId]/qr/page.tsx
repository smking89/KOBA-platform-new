import Link from "next/link";
import { QR_GAME_STYLES, QR_GAME_STYLE_NAMES, type QrKind, cleanQrDesign, guildQrStyle, prisma, qrKind, qrScanHistory } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { ConfirmButton } from "@/components/ConfirmButton";
import { QrStudio } from "@/components/qr/QrStudio";
import { QrPreview } from "@/components/qr/QrPreview";
import { GameQrPreview } from "@/components/qr/GameQrPreview";
import { deleteQr, repeatQrInGame, saveQr, sendQrTest, sendQrToGame, setQrStyle, toggleQr } from "./actions";

export const metadata = { title: "QR codes" };

type Q = { saved?: string; error?: string; edit?: string; new?: string; sent?: string; repeating?: string; tested?: string };

export default async function QrCodes({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<Q> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const base = `${(process.env.WEB_URL ?? "").replace(/\/$/, "")}/q/`;
  const [codes, servers, qrStyle] = await Promise.all([
    prisma.qrCode.findMany({ where: { guildId }, orderBy: { createdAt: "desc" } }),
    prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    guildQrStyle(guildId),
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
      {q.tested ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> Test sent: codes A and B are in game chat now. Scan each with your phone, then pick the one that worked below.
        </p>
      ) : null}
      {q.saved || q.sent || q.repeating ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" />
          {q.saved === "style" ? "In-game QR style saved." : q.sent ? "Sent to game chat." : q.repeating ? (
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
      <ul className="space-y-3">
        {codes.map((c) => {
          const days = history.get(c.id) ?? [];
          const peak = Math.max(1, ...days.map((d) => d.count));
          const week = days.slice(-7).reduce((s, d) => s + d.count, 0);
          const content = c.content as Record<string, string>;
          return (
            <li key={c.id} className="card">
              <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-4 xl:grid-cols-[150px_minmax(0,1fr)_minmax(0,300px)]">
                <QrPreview payload={`${base}${c.slug}`} design={cleanQrDesign(c.design)} logoImage={c.logoImage} fileName={c.name.replace(/[^\w-]+/g, "-").toLowerCase() || "koba-qr"} />
                <div className="min-w-0 space-y-2">
                  <div>
                    <p className="font-display text-lg font-bold leading-tight">
                      {c.name} {c.enabled ? null : <span className="ml-1 rounded-full bg-koba-gold px-2 py-0.5 align-middle text-[10px] font-bold text-koba-black">PAUSED</span>}
                    </p>
                    <p className="text-xs text-soft">{qrKind(c.kind)?.title ?? c.kind}</p>
                  </div>
                  <p className="truncate text-sm" title={content.url ?? content.invite ?? content.code}>
                    <Icon name="link" size={14} className="mr-1 inline" />
                    {content.url ?? content.invite ?? `Coupon ${content.code ?? ""}`}
                  </p>
                  <p className="break-all font-mono text-xs text-muted">{base}{c.slug}</p>
                  <div className="flex items-end gap-3">
                    <p className="shrink-0">
                      <span className="font-display text-2xl font-bold">{c.scans}</span> <span className="text-xs text-soft">scans · {week} this week</span>
                    </p>
                    <div className="flex h-8 min-w-0 flex-1 items-end gap-0.5" aria-label="Scans per day, last 14 days">
                      {days.map((d) => (
                        <span key={d.day} title={`${d.day}: ${d.count}`} className="flex-1 rounded-sm bg-koba-green" style={{ height: `${Math.max(8, (d.count / peak) * 100)}%`, opacity: d.count ? 1 : 0.2 }} />
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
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
                </div>
                <div className="col-span-2 min-w-0 space-y-2 xl:col-span-1">
                  <p className="text-xs font-semibold text-soft">In game it looks like this</p>
                  <GameQrPreview url={`${base}${c.slug}`} promo={content.promo ?? ""} style={qrStyle} />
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
                        <p className="text-xs text-muted">None picked = every server.</p>
                        <button className="btn-primary min-h-10 text-sm">Send now</button>
                      </form>
                      <form action={repeatQrInGame.bind(null, guildId, c.id)} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                        <input type="hidden" name="promo" value={content.promo ?? ""} />
                        <label className="text-sm">
                          <span className="font-semibold">Repeat every (minutes)</span>
                          <input name="everyMinutes" type="number" inputMode="numeric" min={5} max={1440} defaultValue={30} className="field mt-1 w-28" />
                        </label>
                        <button className="btn-ghost min-h-11 text-sm">Repeat it</button>
                      </form>
                    </details>
                  ) : (
                    <p className="text-xs text-muted">Add a game server to send it in game.</p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {!designing && servers.length ? (
        <section className="card mt-4 space-y-3">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
            <Icon name="qr" size={22} /> In-game QR test
          </h2>
          <p className="text-sm text-soft">
            Rust Console can only draw a QR with text, and some servers filter special characters. Send the test while you&apos;re in game: it shows the same code drawn two ways. Scan each with your phone, then keep the one that worked. Every QR KOBA sends in game uses it.
          </p>
          <form action={sendQrTest.bind(null, guildId)} className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              <span className="font-semibold">Server</span>
              <select name="serverId" className="field mt-1 min-w-48">
                {servers.map((sv) => (
                  <option key={sv.id} value={sv.id}>
                    {sv.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-primary">Send test</button>
          </form>
          <form action={setQrStyle.bind(null, guildId)} className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <span className="text-sm font-semibold">Style in use:</span>
            {QR_GAME_STYLES.map((st) => (
              <label key={st} className="cursor-pointer">
                <input type="radio" name="qrStyle" value={st} defaultChecked={qrStyle === st} className="peer sr-only" />
                <span className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:font-bold peer-checked:ring-1 peer-checked:ring-white">{QR_GAME_STYLE_NAMES[st]}</span>
              </label>
            ))}
            <button className="btn-ghost min-h-10 text-sm">Save</button>
          </form>
        </section>
      ) : null}
      <p className="mt-4 text-sm text-soft">
        Need a quick code without tracking? Use the free <Link href="/tools/qr" className="font-semibold text-koba-red underline">QR code maker</Link>.
      </p>
    </>
  );
}
