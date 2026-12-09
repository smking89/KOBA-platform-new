import { notFound } from "next/navigation";
import { serverMapView } from "@kobabot/core";
import { EmbedFrame, isClear } from "@/components/embed/EmbedFrame";
import { LiveMap } from "@/components/maps/LiveMap";
import { SyncedBadge, WipeInfo } from "@/components/maps/WipeInfo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ serverId: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props) {
  const m = await serverMapView((await params).serverId);
  return m ? { title: `${m.name} live map` } : {};
}

/** KOBA Live Map widget: the server's map, this wipe's monuments and live events. ?wipe=0 hides the wipe card, ?bg=clear for overlays. */
export default async function EmbedMap({ params, searchParams }: Props) {
  const [{ serverId }, q] = await Promise.all([params, searchParams]);
  const m = await serverMapView(serverId);
  if (!m) notFound();
  const showWipe = q.wipe !== "0";
  return (
    <EmbedFrame
      clear={isClear(q.bg)}
      refresh={60}
      credit="KOBA Live Map"
      title={
        <>
          <h1 className="min-w-0 flex-1 truncate font-display text-lg font-bold">{m.name}</h1>
          {m.wipe?.synced ? <SyncedBadge ago={m.wipe.synced} /> : null}
        </>
      }
    >
      <div className="space-y-3">
        {m.kind === "picture" && m.image ? (
          <LiveMap src={m.image} width={m.width} height={m.height} worldSize={m.worldSize} border={m.border} monuments={m.monuments} events={m.events} pollUrl={`/api/maps/server/${m.serverId}/live`} alt={`${m.name} map`} />
        ) : m.kind === "drawn" && m.image ? (
          <figure className="space-y-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.image} alt={`${m.name} map, drawn by KOBA`} width={m.width} height={m.height} className="block h-auto w-full rounded-2xl border border-line" />
            <figcaption className="text-xs text-muted">KOBA&apos;s drawing of this wipe&apos;s seed with the monuments that spawned. Approximate, not the game&apos;s exact map.</figcaption>
          </figure>
        ) : (
          <p className="card text-sm text-soft">The map shows once KOBA reads this wipe&apos;s seed from the server.</p>
        )}
        {showWipe && m.wipe ? (
          <section className="card">
            <WipeInfo w={m.wipe} showName={false} preview />
          </section>
        ) : null}
      </div>
    </EmbedFrame>
  );
}
