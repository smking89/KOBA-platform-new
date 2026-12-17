import { prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { GamePreview, StyledTextField } from "@/components/TextStyler";
import { addAnnouncement, deleteAnnouncement, sendBroadcast, toggleAnnouncement } from "../setup-actions";

export const metadata = { title: "Broadcasts" };

export default async function Broadcasts({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [servers, announcements] = await Promise.all([
    prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.announcement.findMany({ where: { guildId }, orderBy: { createdAt: "asc" } }),
  ]);
  const serverChips = (name: string, picked: string[] = []) => (
    <div className="flex flex-wrap gap-2">
      {servers.map((sv) => (
        <label key={sv.id} className="cursor-pointer">
          <input type="checkbox" name={name} value={sv.id} defaultChecked={picked.includes(sv.id)} className="peer sr-only" />
          <span className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:ring-1 peer-checked:ring-white peer-checked:font-bold peer-checked:text-white">{sv.name}</span>
        </label>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader title="Broadcasts" subtitle="Say something to every player now, or on a timer. Gradient colours work: tap Style text." />
      {q.saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> {q.saved === "sent" ? "Sent." : "Saved."}
        </p>
      ) : null}
      {q.error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
        </p>
      ) : null}
      {servers.length === 0 ? <Empty>Add a game server first, under Servers.</Empty> : null}

      <form action={sendBroadcast.bind(null, guildId)} className="card space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="broadcast" size={22} /> Send now
        </h2>
        <StyledTextField name="message" defaultValue="" placeholder="Server restart in 10 minutes" />
        <details className="rounded-2xl border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold">Add a QR code (optional)</summary>
          <div className="mt-3 space-y-3">
            <Field label="QR link" hint="Players scan it from their screen with a phone. Short links work best (up to 80 characters).">
              <input name="qrUrl" type="url" placeholder="https://discord.gg/yourserver" className="field" />
            </Field>
            <Field label="Words next to the code" hint="Up to 4 lines, split with |. First two show in gold.">
              <input name="qrPromo" maxLength={300} placeholder="JOIN OUR DISCORD | FREE KITS | Scan with your phone" className="field" />
            </Field>
          </div>
        </details>
        <p className="text-sm font-semibold">Servers</p>
        {serverChips("serverIds")}
        <p className="text-xs text-muted">None picked = every server.</p>
        <button className="btn-primary w-full sm:w-auto">Send to players</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Timed announcements</h2>
        {announcements.length === 0 ? <p className="text-sm text-muted">None yet.</p> : null}
        <ul className="space-y-3">
          {announcements.map((a) => (
            <li key={a.id} className="space-y-2 rounded-2xl border border-line bg-[#0d1433] p-3">
              {a.message ? <GamePreview styled={a.message} /> : null}
              {a.qrUrl ? (
                <p className="flex items-center gap-2 text-sm text-soft">
                  <Icon name="link" size={16} /> QR code: {a.qrUrl}
                  {a.qrPromo ? ` · ${a.qrPromo}` : ""}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-soft">
                  Every {a.everyMinutes} min · {a.serverIds.length ? servers.filter((sv) => a.serverIds.includes(sv.id)).map((sv) => sv.name).join(", ") : "all servers"}
                  {a.enabled ? "" : " · paused"}
                </span>
                <span className="flex gap-2">
                  <form action={toggleAnnouncement.bind(null, guildId, a.id)}>
                    <button className="btn-ghost min-h-10 text-sm">{a.enabled ? "Pause" : "Resume"}</button>
                  </form>
                  <form action={deleteAnnouncement.bind(null, guildId, a.id)}>
                    <button className="btn-ghost min-h-10 text-sm text-koba-red">Delete</button>
                  </form>
                </span>
              </div>
            </li>
          ))}
        </ul>
        <form action={addAnnouncement.bind(null, guildId)} className="space-y-3 border-t border-line pt-3">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="plus" size={18} /> New announcement
          </p>
          <StyledTextField name="message" defaultValue="" placeholder="Join our Discord: discord.gg/koba" />
          <details className="rounded-2xl border border-line p-3">
            <summary className="cursor-pointer text-sm font-semibold">Add a QR code (optional)</summary>
            <div className="mt-3 space-y-3">
              <Field label="QR link" hint="Players scan it from their screen with a phone. Short links work best (up to 80 characters).">
                <input name="qrUrl" type="url" placeholder="https://discord.gg/yourserver" className="field" />
              </Field>
              <Field label="Words next to the code" hint="Up to 4 lines, split with |. First two show in gold.">
                <input name="qrPromo" maxLength={300} placeholder="JOIN OUR DISCORD | FREE KITS | Scan with your phone" className="field" />
              </Field>
            </div>
          </details>
          <Field label="Every (minutes)">
            <input name="everyMinutes" type="number" inputMode="numeric" min={5} max={1440} defaultValue={30} className="field" />
          </Field>
          <p className="text-sm font-semibold">Servers</p>
          {serverChips("serverIds")}
          <p className="text-xs text-muted">None picked = every server.</p>
          <button className="btn-primary w-full sm:w-auto">Add announcement</button>
        </form>
      </section>

      <p className="mt-4 text-sm text-soft">
        Messages for joins, purchases, ZORP, ORP and every other feature are under <Link href={`/dashboard/${guildId}/messages`} className="font-semibold text-koba-red underline">Messages</Link>. Make gradient text with the free{" "}
        <Link href="/tools/gradient-text" className="font-semibold text-koba-red underline">text styler</Link>.
      </p>
    </>
  );
}
