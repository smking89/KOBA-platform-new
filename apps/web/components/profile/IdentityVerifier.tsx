"use client";
import { useActionState, useEffect, useState } from "react";
import { cancelIdentityAction, startIdentityAction } from "@/lib/identity-actions";
import { Icon } from "../Icon";
import { Select } from "../Select";

export interface ChallengeJson {
  id: string;
  platform: "xbox" | "psn";
  name: string;
  server: string;
  status: "pending" | "verified" | "expired" | "cancelled" | "failed";
  reason: string | null;
  steps: { id: string; label: string; group: string; done: boolean }[];
  expiresAt: string | Date;
}

function left(until: string | Date) {
  const s = Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Start KOBA's random in-game challenge, then watch it tick off live. */
export function IdentityVerifier({ servers, initial, canXbox }: { servers: { id: string; name: string; community: string }[]; initial: ChallengeJson | null; canXbox: boolean }) {
  const [platform, setPlatform] = useState<"xbox" | "psn">(canXbox ? "xbox" : "psn");
  const [error, start, starting] = useActionState(startIdentityAction, "");
  const [c, setC] = useState<ChallengeJson | null>(initial);
  const [, tick] = useState(0);

  useEffect(() => setC(initial), [initial]);

  // While a challenge runs: refresh it every 4 s and the countdown every second.
  const pending = c?.status === "pending" && new Date(c.expiresAt).getTime() > Date.now();
  useEffect(() => {
    if (!pending) return;
    const clock = setInterval(() => tick((n) => n + 1), 1000);
    const poll = setInterval(async () => {
      const r = await fetch("/api/identity/challenge", { cache: "no-store" }).catch(() => null);
      if (!r?.ok) return;
      const j = (await r.json()) as { challenge: ChallengeJson | null };
      setC(j.challenge);
      if (j.challenge?.status === "verified") location.reload();
    }, 4000);
    return () => (clearInterval(clock), clearInterval(poll));
  }, [pending]);

  if (pending && c) {
    return (
      <div className="space-y-3 rounded-xl border-2 border-white p-4" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold tracking-[0.08em] uppercase">Identity verification · waiting for you</p>
          <p className="font-display text-lg font-bold tabular-nums">{left(c.expiresAt)}</p>
        </div>
        <p className="text-sm">
          Join <b>{c.server}</b> as <b>{c.name}</b> on {c.platform === "psn" ? "PlayStation" : "Xbox"}. Open the Quick Chat wheel and send these messages in this order:
        </p>
        <ol className="space-y-2">
          {c.steps.map((s, n) => (
            <li key={n} className={`flex items-center gap-3 rounded-lg border p-3 ${s.done ? "border-koba-green" : "border-white/15"}`}>
              <span className="font-display w-6 text-center text-lg font-bold">{s.done ? <Icon name="check" size={20} /> : n + 1}</span>
              <span className="min-w-0">
                <span className="block font-bold text-white">{s.label}</span>
                <span className="text-xs text-muted">Quick Chat · {s.group}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted">Any other Quick Chat in between starts the list again. This page updates by itself.</p>
        <form action={cancelIdentityAction}>
          <button className="btn-ghost min-h-11 px-4">Cancel</button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {c && c.status !== "pending" && c.status !== "verified" ? (
        <p className="flex items-center gap-2 text-sm" role="alert">
          <Icon name="warning" size={18} /> {c.status === "cancelled" ? "Challenge cancelled." : (c.reason ?? "Time ran out. Start a new challenge.")}
        </p>
      ) : null}
      {servers.length === 0 ? (
        <p className="text-sm text-muted">No KOBA game server is online right now, so the in-game check can't run. Try again a bit later.</p>
      ) : (
        <form action={start} className="space-y-3">
          <p className="text-sm font-bold">Verify in game</p>
          <div className="flex gap-2" role="radiogroup" aria-label="Platform">
            {(["xbox", "psn"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={platform === p}
                disabled={p === "xbox" && !canXbox}
                onClick={() => setPlatform(p)}
                className={`min-h-11 flex-1 rounded-xl px-4 text-sm ${platform === p ? "border-2 border-white bg-koba-black font-bold text-white" : "border border-white/15 text-muted"}`}
              >
                {p === "psn" ? "PlayStation" : "Xbox"}
              </button>
            ))}
          </div>
          <input type="hidden" name="platform" value={platform} />
          <input name="name" required maxLength={32} autoComplete="off" placeholder={platform === "psn" ? "Your PSN name" : "Your Xbox gamertag"} className="field w-full" aria-label={platform === "psn" ? "PSN name" : "Gamertag"} />
          <Select name="server" aria-label="Server to verify on" className="field w-full">
            {servers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.community}
              </option>
            ))}
          </Select>
          {error ? (
            <p className="flex items-center gap-2 text-sm" role="alert">
              <Icon name="warning" size={18} /> {error}
            </p>
          ) : null}
          <button className="btn-primary min-h-11 w-full px-4" disabled={starting}>
            {starting ? "Starting…" : "Get my challenge"}
          </button>
          <p className="text-xs text-muted">KOBA picks 3 random Quick Chat messages. Send them on that server within 10 minutes and your name is verified everywhere.</p>
        </form>
      )}
    </div>
  );
}
