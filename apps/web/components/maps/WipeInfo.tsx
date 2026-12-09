import Link from "next/link";
import type { WipeView } from "@kobabot/core";

/** "Synced 2m ago" pill: KOBA read this server's console that long ago. */
export function SyncedBadge({ ago }: { ago: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-[11px] font-bold text-soft">
      <span className="size-1.5 rounded-full bg-koba-green" aria-hidden />
      Synced {ago}
    </span>
  );
}

/** One server's current wipe: when it wiped, the seed and size, and the monuments that spawned (read from the console). */
export function WipeInfo({ w, showName = true, preview }: { w: WipeView; showName?: boolean; preview?: boolean }) {
  const mapHref = w.seed && w.size ? `/maps?seed=${w.seed}&size=${w.size}&server=${w.serverId}` : null;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {showName ? <span className="min-w-0 flex-1 truncate font-bold text-white">{w.name}</span> : null}
        {w.synced ? <SyncedBadge ago={w.synced} /> : null}
      </div>
      <p className="text-sm text-soft">
        {w.wiped ? <>Wiped <span className="font-semibold text-white">{w.wiped}</span></> : "Current wipe"}
        {w.seed && w.size ? (
          <>
            {" · "}Seed <span className="font-semibold text-white">{w.seed}</span> · Size <span className="font-semibold text-white">{w.size}</span>
          </>
        ) : null}
      </p>
      {w.monuments.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label={`Monuments on ${w.name} this wipe`}>
          {w.monuments.map((m) => (
            <li key={m} className="rounded-full border border-line px-2.5 py-1 text-xs text-white">
              {m}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted">The monument list shows after KOBA reads it from the server.</p>
      )}
      {mapHref && !preview ? (
        <Link href={mapHref} className="inline-flex min-h-10 items-center text-sm font-semibold text-white underline">
          See the map (KOBA&apos;s drawing, approximate)
        </Link>
      ) : null}
    </div>
  );
}
