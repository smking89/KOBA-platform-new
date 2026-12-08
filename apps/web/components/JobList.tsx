import type { GuildJob } from "@kobabot/core";
import { Icon } from "./Icon";

type Report = { created?: string[]; skipped?: string[]; failed?: string[]; panels?: string[]; warnings?: string[]; updated?: string[]; error?: string };

/** Recent template and restore runs, with what was created and what went wrong. */
export function JobList({ jobs }: { jobs: GuildJob[] }) {
  if (jobs.length === 0) return null;
  return (
    <section className="card space-y-2" aria-label="Recent runs">
      <h2 className="text-sm font-bold">Recent runs</h2>
      <ul className="divide-y divide-line">
        {jobs.map((j) => {
          const r = (j.result ?? {}) as Report & { layout?: Report; config?: Report; renamed?: string };
          const parts = [r, r.layout, r.config].filter(Boolean) as Report[];
          const count = (k: keyof Report) => parts.reduce((n, p) => n + (Array.isArray(p[k]) ? (p[k] as string[]).length : 0), 0);
          const problems = parts.flatMap((p) => [...(p.failed ?? []), ...(p.warnings ?? [])]);
          const running = j.status === "PENDING" || j.status === "RUNNING";
          return (
            <li key={j.id} className="py-2 text-sm">
              <div className="flex items-center gap-2">
                <Icon
                  name={running ? "clock" : j.status === "FAILED" ? "failed" : "check"}
                  size={18}
                  className={running ? "text-muted" : "text-white"}
                />
                <span className="font-semibold">{j.type === "RESTORE" ? "Restore" : j.type === "REMOVE_MODULE" ? "Remove module" : "Build"}</span>
                <span className="text-muted">
                  {running ? "working…" : j.status === "FAILED" ? "failed" : `${count("created")} created, ${count("updated")} updated, ${count("skipped")} kept`}
                </span>
                <span className="ml-auto text-xs text-muted">{j.createdAt.toLocaleString()}</span>
              </div>
              {r.error ? <p className="mt-1 text-koba-red">{r.error}</p> : null}
              {problems.length ? (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-muted">{problems.length} note{problems.length === 1 ? "" : "s"}</summary>
                  <ul className="mt-1 list-disc pl-5 text-xs text-neutral-300">
                    {problems.slice(0, 30).map((p, n) => (
                      <li key={n}>{p}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
