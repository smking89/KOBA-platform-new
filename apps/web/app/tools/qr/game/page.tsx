import Link from "next/link";
import { guildQrStyle, prisma } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { Icon } from "@/components/Icon";
import { PendingButton } from "@/components/PendingButton";
import { GameQrPreview } from "@/components/qr/GameQrPreview";
import { managedBotGuildIds, requireSession } from "@/lib/session";
import { sendFreeQrToGame } from "./actions";

export const metadata = { title: "Show a QR code in game · KOBA", robots: { index: false } };

type Q = { url?: string; promo?: string; design?: string; error?: string };

/** The free QR maker's way into game chat: pick one of your servers and send the link as an in-game QR. */
export default async function QrToGame({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const url = (q.url ?? "").slice(0, 500);
  const session = await requireSession(`/tools/qr/game?${new URLSearchParams(Object.entries(q).filter(([, v]) => typeof v === "string") as [string, string][])}`);
  const guildIds = await managedBotGuildIds(session);
  const guilds = await prisma.guild.findMany({
    where: { id: { in: guildIds } },
    select: { id: true, name: true, servers: { where: { enabled: true }, select: { id: true, name: true }, orderBy: { name: "asc" } } },
    orderBy: { name: "asc" },
  });
  const targets = guilds.flatMap((g) => g.servers.map((s) => ({ value: `${g.id}:${s.id}`, label: guilds.length > 1 ? `${g.name} · ${s.name}` : s.name })));
  const style = guilds[0] ? await guildQrStyle(guilds[0].id) : "blocks";
  const sample = `${(process.env.WEB_URL ?? "https://beta.koba.games").replace(/\/$/, "")}/q/xxxxxx`;

  return (
    <PublicShell active="/tools">
      <Link href="/tools/qr" className="text-sm text-muted">QR code maker</Link>
      <h1 className="mb-1 font-display text-2xl font-bold title-shadow">Show it in game</h1>
      <p className="mb-4 max-w-2xl text-sm text-soft">
        Rust only shows text in chat, so the code goes in as plain white squares: your colours, pattern, logo and frame stay on the PNG. KOBA gives the link a short scan link so the in-game code is small enough to read, and counts its scans.
      </p>
      {q.error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
        </p>
      ) : null}
      {!url ? (
        <p className="card text-sm">Make a Link code in the <Link href="/tools/qr" className="font-semibold underline">QR code maker</Link> first.</p>
      ) : !targets.length ? (
        <p className="card text-sm">
          You need a Discord server with KOBAbot and a game server added. <Link href="/dashboard" className="font-semibold underline">Open your dashboard</Link>
        </p>
      ) : (
        <form action={sendFreeQrToGame} className="grid max-w-3xl gap-4 sm:grid-cols-[minmax(0,1fr)_260px]">
          <div className="card min-w-0 space-y-3">
            <input type="hidden" name="url" value={url} />
            <input type="hidden" name="design" value={q.design ?? ""} />
            <p className="truncate text-sm"><span className="font-semibold">Link:</span> <span className="text-soft">{url}</span></p>
            <label className="block text-sm">
              <span className="font-semibold">Game server</span>
              <select name="target" className="field mt-1" defaultValue={targets[0]?.value}>
                {targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-semibold">Words next to the code</span>
              <span className="block text-xs text-muted">Up to 4 lines, split with |. First two show in gold.</span>
              <input name="promo" maxLength={300} defaultValue={q.promo ?? ""} placeholder="FREE VIP+ | CODE FREE | Scan with your phone" className="field mt-1" />
            </label>
            <PendingButton className="btn-go w-full" pending="Sending…">
              <Icon name="broadcast" size={18} /> Send to game chat
            </PendingButton>
            <p className="text-xs text-muted">It's saved under QR codes in that server's dashboard, where you can repeat it on a timer.</p>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-soft">In game it looks like this</p>
            <GameQrPreview url={sample} promo={q.promo ?? ""} style={style} />
          </div>
        </form>
      )}
    </PublicShell>
  );
}
