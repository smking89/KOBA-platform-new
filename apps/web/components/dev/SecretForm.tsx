"use client";
import { type ReactNode, useActionState, useState } from "react";

export type SecretState = { secret?: string; error?: string; note?: string } | null;

/** A form whose action returns a secret to show once (API key, signing secret, client secret). */
export function SecretForm({ action, children, submit, className = "", quiet = false }: { action: (prev: SecretState, fd: FormData) => Promise<SecretState>; children?: ReactNode; submit: string; className?: string; quiet?: boolean }) {
  const [state, run, pending] = useActionState(action, null);
  const [copied, setCopied] = useState(false);
  return (
    <form action={run} className={`space-y-3 ${className}`}>
      {children}
      <button className={`${quiet ? "btn-ghost" : "btn-primary"} min-h-10 px-4 text-sm`} disabled={pending}>
        {pending ? "Working…" : submit}
      </button>
      {state?.error ? (
        <p role="alert" className="text-sm text-koba-red">
          {state.error}
        </p>
      ) : null}
      {state?.secret ? (
        <div className="space-y-2 rounded-xl border-2 border-white p-3">
          <p className="text-sm font-bold">{state.note ?? "Copy it now. You won't see it again."}</p>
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
        </div>
      ) : null}
    </form>
  );
}
