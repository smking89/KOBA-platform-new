"use client";
import { useActionState, useState } from "react";
import type { FollowableServer } from "@kobabot/core";
import type { WipeAlertState } from "@/app/developer/official/actions";

/** Pick servers to follow and paste a Discord channel webhook (or your site's https URL). */
export function WipeAlertForm({ action, servers }: { action: (prev: WipeAlertState, fd: FormData) => Promise<WipeAlertState>; servers: FollowableServer[] }) {
  const [state, run, pending] = useActionState(action, null);
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const q = find.trim().toLowerCase();
  const shown = servers.filter((g) => !q || g.name.toLowerCase().includes(q) || g.servers.some((s) => s.name.toLowerCase().includes(q)));
  return (
    <form action={run} className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-semibold text-white">1. Servers to follow</legend>
        <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search servers" aria-label="Search servers" className="field" />
        <ul className="max-h-72 divide-y divide-white/8 overflow-y-auto rounded-2xl border border-line">
          {shown.length ? (
            shown.slice(0, 100).map((g) => {
              const on = picked.includes(g.guildId);
              return (
                <li key={g.guildId}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                    <input
                      type="checkbox"
                      name="follow"
                      value={g.guildId}
                      checked={on}
                      onChange={() => setPicked((p) => (on ? p.filter((x) => x !== g.guildId) : [...p, g.guildId]))}
                      className="size-4 accent-[#22c55e]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-white">{g.name}</span>
                      <span className="block truncate text-xs text-soft">{g.servers.map((s) => s.name).join(" · ")}</span>
                    </span>
                  </label>
                </li>
              );
            })
          ) : (
            <li className="p-3 text-sm text-soft">{servers.length ? "No server matches that." : "No KOBA servers are synced yet."}</li>
          )}
        </ul>
        <p className="text-xs text-muted">{picked.length ? `${picked.length} picked` : "Pick one or more (up to 25)."}</p>
      </fieldset>
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-white">2. Where to send them</span>
        <input name="url" type="url" required placeholder="https://discord.com/api/webhooks/…" className="field" />
        <span className="block text-xs text-muted">Discord: channel settings &gt; Integrations &gt; Webhooks &gt; New Webhook &gt; Copy Webhook URL. Or your own site&apos;s https address.</span>
      </label>
      <button className="btn-primary min-h-11 px-5" disabled={pending || !picked.length}>
        {pending ? "Saving…" : "Start wipe alerts"}
      </button>
      {state?.error ? (
        <p role="alert" className="text-sm text-koba-red">
          {state.error}
        </p>
      ) : null}
      {state?.ok ? (
        <div className="space-y-2 rounded-xl border-2 border-white p-3" role="status">
          <p className="text-sm font-bold">{state.ok}</p>
          {state.secret ? (
            <>
              <code className="block break-all rounded-lg bg-black/40 p-2 font-mono text-xs">{state.secret}</code>
              <button
                type="button"
                className="btn-ghost min-h-9 px-3 text-xs"
                onClick={() => {
                  void navigator.clipboard.writeText(state.secret!);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
