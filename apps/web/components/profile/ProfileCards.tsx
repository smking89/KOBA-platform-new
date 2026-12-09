import Link from "next/link";
import type { ReactNode } from "react";
import type { Card, Row } from "./page-data";
import { CopyButton } from "../tools/CopyButton";
import { WipeInfo } from "../maps/WipeInfo";
import { requestToJoinAction } from "@/lib/clan-actions";

/**
 * The template's cards, one centred column under the Linktree header, in KOBA navy with red accents.
 * Every number comes from the page's real data (see page-data.ts); empty cards say what fills them.
 */
export function ProfileCards({ cards, preview }: { cards: Card[]; preview?: boolean }) {
  return (
    <div className="mt-6 space-y-4">
      {cards.map((c, i) => (
        <CardView key={`${c.type}-${i}`} c={c} preview={preview} />
      ))}
    </div>
  );
}

function Shell({ title, tag, children, accent }: { title: string; tag?: string; children: ReactNode; accent?: boolean }) {
  return (
    <section className={`rounded-[22px] border p-4 ${accent ? "border-koba-red/70 bg-[linear-gradient(160deg,#1a1f4f,#111a3d_60%)] shadow-[0_0_28px_-12px_#f80801]" : "border-line bg-surface"}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[13px] font-bold tracking-[0.12em] text-muted uppercase">{title}</h2>
        {tag ? <span className="shrink-0 rounded-full border border-line px-2.5 py-0.5 text-[11px] font-bold text-soft">{tag}</span> : null}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Bar = ({ pct, label }: { pct: number; label: string }) => (
  <div className="h-2.5 overflow-hidden rounded-full bg-koba-black ring-1 ring-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)} aria-label={label}>
    <div className="h-full rounded-full bg-[linear-gradient(90deg,#f80801,#ff6a3d)]" style={{ width: `${Math.max(2, Math.min(1, pct) * 100)}%` }} />
  </div>
);

function RowView({ r, preview }: { r: Row; preview?: boolean }) {
  const body = (
    <>
      {r.art ? (
        <img src={r.art} alt="" width={36} height={36} loading="lazy" className="size-9 shrink-0" />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-koba-black font-display text-xs font-bold text-white ring-1 ring-line">{r.initials ?? "?"}</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-bold text-white">{r.title}</span>
          {r.tag ? <span className="shrink-0 rounded-full bg-koba-red px-2 py-px text-[10px] font-bold tracking-wide text-white uppercase">{r.tag}</span> : null}
        </span>
        {r.sub ? <span className="block truncate text-xs text-muted">{r.sub}</span> : null}
      </span>
      {r.right ? <span className="shrink-0 text-sm font-bold text-soft tabular-nums">{r.right}</span> : null}
    </>
  );
  return r.href && !preview ? (
    <Link href={r.href} className="flex min-h-12 items-center gap-3 rounded-xl px-1 py-1.5 hover:bg-surface-2">
      {body}
    </Link>
  ) : (
    <div className="flex min-h-12 items-center gap-3 px-1 py-1.5">{body}</div>
  );
}

function CardView({ c, preview }: { c: Card; preview?: boolean }) {
  switch (c.type) {
    case "score":
      return (
        <Shell title={c.label} accent>
          <div className="flex items-end justify-between gap-3">
            <p className="font-display text-[44px] leading-none font-bold text-white tabular-nums title-shadow">{c.value}</p>
            {c.rank ? (
              <div className="text-right">
                <p className="text-[11px] font-bold tracking-wide text-muted uppercase">Ranking</p>
                <p className="font-display text-2xl font-bold text-koba-gold tabular-nums">{c.rank}</p>
              </div>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            {c.sub ? <span className="text-soft">{c.sub}</span> : <span />}
            {c.delta ? <span className={`font-bold ${c.delta.startsWith("-") ? "text-koba-red" : "text-koba-green"}`}>{c.delta}</span> : null}
          </div>
        </Shell>
      );
    case "progress":
      return (
        <Shell title={c.title}>
          <div className="mb-2 flex items-baseline justify-between">
            <span className="font-display text-2xl font-bold text-white">Level {c.level}</span>
            <span className="text-xs text-muted tabular-nums">{c.xp.toLocaleString("en-US")} XP</span>
          </div>
          <Bar pct={c.pct} label="Progress to the next level" />
          <p className="mt-1.5 text-xs text-muted">
            {c.need.toLocaleString("en-US")} XP to level {c.level + 1}. {c.note}
          </p>
        </Shell>
      );
    case "stats":
      return (
        <Shell title={c.title} tag={c.tag}>
          <dl className="grid grid-cols-3 gap-2">
            {c.items.map((s) => (
              <div key={s.label} className="rounded-xl bg-koba-black/70 px-2 py-2.5 text-center ring-1 ring-line">
                <dd className="font-display text-xl font-bold text-white tabular-nums">{s.value}</dd>
                <dt className="mt-0.5 truncate text-[10.5px] font-bold tracking-wide text-muted uppercase">{s.label}</dt>
              </div>
            ))}
          </dl>
        </Shell>
      );
    case "badges":
      return (
        <Shell title={c.title} tag={c.badges.length ? String(c.badges.length) : undefined}>
          {c.badges.length ? (
            <ul className="grid grid-cols-4 gap-2" aria-label={c.title}>
              {c.badges.map((b) => (
                <li key={b.id} className="flex flex-col items-center gap-1 rounded-xl bg-koba-black/70 p-2 text-center ring-1 ring-line">
                  <img src={`/ranks/free/${b.art}.svg`} alt="" width={44} height={44} loading="lazy" className="size-11" />
                  <span className="line-clamp-2 text-[10.5px] leading-tight text-soft">{b.label}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{c.hint || "No badges yet."}</p>
          )}
        </Shell>
      );
    case "ranks":
      return (
        <Shell title={c.title} tag={c.tag}>
          <ul className="divide-y divide-line">
            {c.rows.map((r) => (
              <li key={r.label} className="flex items-center justify-between gap-3 py-2.5">
                <span className="text-sm text-soft">{r.label}</span>
                <span className="font-display text-lg font-bold text-white tabular-nums">{r.value}</span>
              </li>
            ))}
          </ul>
        </Shell>
      );
    case "bars": {
      const max = Math.max(...c.bars.map((b) => b.value), 0);
      return (
        <Shell title={c.title} tag={c.tag}>
          {max > 0 ? (
            <div className="flex h-32 items-end gap-2">
              {c.bars.map((b, i) => (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[10px] text-muted tabular-nums">{b.text}</span>
                  <div className="w-full rounded-t-md bg-[linear-gradient(180deg,#f80801,#8a0a2a)]" style={{ height: `${Math.max(4, (b.value / max) * 100)}%` }} />
                  <span className="text-[10.5px] text-muted">{b.label}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">{c.empty}</p>
          )}
        </Shell>
      );
    }
    case "list":
      return (
        <Shell title={c.title} tag={c.tag}>
          {c.rows.length ? (
            <div className="-mx-1 divide-y divide-line">
              {c.rows.map((r, i) => (
                <RowView key={i} r={r} preview={preview} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">{c.empty}</p>
          )}
        </Shell>
      );
    case "achievements":
      return (
        <Shell title={c.title} tag={`${c.items.filter((a) => a.pct >= 1).length}/${c.items.length}`}>
          <ul className="space-y-3">
            {c.items.map((a) => (
              <li key={a.title}>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold text-white">{a.title}</span>
                  <span className={`text-[11px] font-bold tracking-wide uppercase ${a.pct >= 1 ? "text-koba-green" : "text-muted"}`}>{a.pct >= 1 ? "Completed" : `${Math.floor(a.pct * 100)}%`}</span>
                </div>
                <p className="mb-1.5 text-xs text-muted">{a.detail}</p>
                <Bar pct={a.pct} label={a.title} />
              </li>
            ))}
          </ul>
        </Shell>
      );
    case "recruit":
      return (
        <Shell title={c.title} accent>
          <p className="text-sm text-soft">{c.text}</p>
          {preview ? null : (
            <form action={requestToJoinAction} className="mt-3">
              <input type="hidden" name="clanId" value={c.clanId} />
              <button disabled={!c.canRequest} className="btn-primary w-full">
                Ask to join
              </button>
            </form>
          )}
        </Shell>
      );
    case "connect":
      return (
        <Shell title={c.title}>
          <p className="text-sm text-soft">Rust Console servers don't join by address. Open Play in game, search the server's name and join from the list.</p>
          <ul className="mt-3 space-y-2">
            {c.names.map((name) => (
              <li key={name} className="flex items-center gap-2 rounded-xl bg-koba-black/70 p-2 pl-3 ring-1 ring-line">
                <span className="min-w-0 flex-1 truncate font-mono text-sm text-white">{name}</span>
                {preview ? null : <CopyButton text={name} label="Copy name" className="btn-primary min-h-10 shrink-0 px-3 text-sm" />}
              </li>
            ))}
          </ul>
          {c.names.length ? null : <p className="mt-2 text-sm text-muted">No game servers added yet.</p>}
        </Shell>
      );
    case "wipe":
      return (
        <Shell title={c.title} tag={c.servers.length > 1 ? `${c.servers.length} servers` : undefined}>
          <div className="space-y-4 divide-y divide-line [&>*+*]:pt-4">
            {c.servers.map((w) => (
              <WipeInfo key={w.serverId} w={w} preview={preview} />
            ))}
          </div>
        </Shell>
      );
    case "note":
      return (
        <Shell title={c.title}>
          <p className="text-sm text-muted">{c.text}</p>
        </Shell>
      );
  }
}
