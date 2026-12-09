import { notFound } from "next/navigation";
import { serverMapView } from "@kobabot/core";
import { EmbedFrame, isClear } from "@/components/embed/EmbedFrame";
import { WipeInfo } from "@/components/maps/WipeInfo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ serverId: string }>; searchParams: Promise<Record<string, string | undefined>> };

/** Wipe card widget (Wipe Alerts): when the server wiped, seed, size and monuments, with "Synced 2m ago". */
export default async function EmbedWipe({ params, searchParams }: Props) {
  const [{ serverId }, q] = await Promise.all([params, searchParams]);
  const m = await serverMapView(serverId);
  if (!m) notFound();
  return (
    <EmbedFrame clear={isClear(q.bg)} refresh={60} credit="KOBA Wipe Alerts">
      <section className="card">
        {m.wipe ? <WipeInfo w={m.wipe} preview /> : <p className="text-sm text-soft">{m.name}: the wipe shows once KOBA reads the server.</p>}
      </section>
    </EmbedFrame>
  );
}
