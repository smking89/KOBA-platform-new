import { MARK_LIMITS, MARK_POSITIONS, MARK_POSITION_LABELS, cleanMark, hasPaidPlan } from "@kobabot/core";
import { PageHeader } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { requireGuild } from "@/lib/session";
import { removeMarkAction, saveMarkStyleAction, uploadMarkAction } from "./actions";

export const metadata = { title: "Map watermark" };

export default async function MapWatermark({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const { saved, error } = await searchParams;
  const { guild } = await requireGuild(guildId);
  const paid = hasPaidPlan(guild);
  const s = cleanMark({ opacity: guild.mapMarkOpacity, size: guild.mapMarkSize, position: guild.mapMarkPos });
  const v = `${guild.mapMarkSha?.slice(0, 8) ?? "koba"}-${s.opacity}-${s.size}-${s.position}`;
  const pct = (n: number) => Math.round(n * 100);
  return (
    <>
      <PageHeader title="Map watermark" subtitle="The mark on maps KOBA draws for your server. Every map gets the grey KOBA mark bottom right; Pro and Max can use their own." />
      {saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} /> {saved === "removed" ? "Removed. Your maps use the KOBA mark again." : "Saved."}
        </p>
      ) : null}
      {error ? (
        <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm" role="alert">
          <Icon name="warning" size={18} /> {error}
        </p>
      ) : null}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card p-2 sm:p-3">
          <img src={`/api/maps/render?seed=1203214132&size=4000&px=512&guild=${guildId}&v=${v}`} alt="Preview of a map with your watermark" width={512} height={512} className="block aspect-square w-full rounded-xl bg-[#24395a]" />
          <p className="px-1 pt-2 text-xs text-muted">Preview on seed 1203214132, 4k.</p>
        </section>
        <aside className="space-y-3">
          {!paid ? (
            <section className="card space-y-2">
              <p className="flex items-center gap-2 font-bold">
                <Icon name="safe" size={18} /> Pro and Max
              </p>
              <p className="text-sm text-soft">Upload your own watermark and choose how see-through it is, its size and where it sits. Your server is on Basic, so maps show the KOBA mark.</p>
            </section>
          ) : (
            <>
              <section className="card space-y-3">
                <h2 className="font-bold">Your mark</h2>
                <form action={uploadMarkAction.bind(null, guildId)} className="space-y-2">
                  <input name="file" type="file" accept="image/png,image/webp,image/svg+xml,image/jpeg" required aria-label="Watermark picture" className="field text-xs file:mr-2 file:rounded-md file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-white" />
                  <p className="text-xs text-muted">A PNG with a see-through background works best. Every upload is virus-scanned.</p>
                  <button className="btn-primary w-full">
                    <Icon name="upload" size={18} /> Upload
                  </button>
                </form>
                {guild.mapMarkSha ? (
                  <form action={removeMarkAction.bind(null, guildId)}>
                    <button className="btn-ghost w-full">Use the KOBA mark instead</button>
                  </form>
                ) : null}
              </section>
              <form action={saveMarkStyleAction.bind(null, guildId)} className="card space-y-3">
                <h2 className="font-bold">How it looks</h2>
                <label className="block text-sm">
                  Transparency: {100 - pct(s.opacity)}% see-through
                  <input type="range" name="opacity" min={pct(MARK_LIMITS.opacity[0])} max={pct(MARK_LIMITS.opacity[1])} defaultValue={pct(s.opacity)} className="mt-1 w-full accent-white" />
                </label>
                <label className="block text-sm">
                  Size: {pct(s.size)}% of the map width
                  <input type="range" name="size" min={pct(MARK_LIMITS.size[0])} max={pct(MARK_LIMITS.size[1])} defaultValue={pct(s.size)} className="mt-1 w-full accent-white" />
                </label>
                <fieldset>
                  <legend className="text-sm">Position</legend>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {MARK_POSITIONS.map((p) => (
                      <label key={p} className="cursor-pointer">
                        <input type="radio" name="position" value={p} defaultChecked={s.position === p} className="peer sr-only" />
                        <span className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm text-soft peer-checked:border-white peer-checked:font-bold peer-checked:text-white peer-checked:ring-1 peer-checked:ring-white peer-focus-visible:ring-2">
                          {MARK_POSITION_LABELS[p]}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button className="btn-primary w-full">Save</button>
                {!guild.mapMarkSha ? <p className="text-xs text-muted">Upload your mark first; until then the preview shows the KOBA mark.</p> : null}
              </form>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
