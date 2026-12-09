import { xboxErrorText } from "@kobabot/core";
import { unlinkXboxAction } from "@/lib/xbox-actions";
import { Icon } from "../Icon";

/** "Xbox account" card on the player's own page: link, see the verified gamertag, unlink. */
export function XboxCard({ xbox, configured, linked, error, removed }: { xbox: { gamertag: string } | null; configured: boolean; linked?: boolean; error?: string; removed?: boolean }) {
  const message = xboxErrorText(error);
  return (
    <section className="card mb-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Icon name="games" size={22} />
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold tracking-[0.08em] uppercase">Xbox account</h2>
            {xbox ? (
              <p className="truncate text-sm">
                <span className="font-bold text-white">{xbox.gamertag}</span> <span className="text-muted">· verified with Xbox</span>
              </p>
            ) : (
              <p className="text-sm text-muted">Link Xbox to prove your gamertag. Nobody else can use it on KOBA servers, and KOBA apps see it as yours.</p>
            )}
          </div>
        </div>
        {xbox ? (
          <form action={unlinkXboxAction}>
            <button type="submit" className="btn-ghost min-h-11 px-4">
              Unlink
            </button>
          </form>
        ) : configured ? (
          <a href="/api/xbox/link" className="btn-primary min-h-11 px-4">
            Link Xbox
          </a>
        ) : null}
      </div>
      {linked && xbox ? (
        <p className="flex items-center gap-2 text-sm">
          <Icon name="check" size={18} /> Xbox linked as {xbox?.gamertag}.
        </p>
      ) : null}
      {removed ? (
        <p className="flex items-center gap-2 text-sm">
          <Icon name="check" size={18} /> Xbox unlinked.
        </p>
      ) : null}
      {message ? (
        <p className="flex items-center gap-2 text-sm" role="alert">
          <Icon name="warning" size={18} /> {message}
        </p>
      ) : null}
    </section>
  );
}
