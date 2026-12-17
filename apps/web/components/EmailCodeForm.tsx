"use client";
import { useActionState } from "react";
import { emailCodeAction, type CodeState } from "@/lib/login-actions";
import { Icon } from "./Icon";

/** Email code: type an email, get a 6-digit code, type it. Used to sign in, or to add an email to an account. */
export function EmailCodeForm({ mode = "login", next }: { mode?: "login" | "add"; next?: string }) {
  const [state, run, pending] = useActionState<CodeState, FormData>(emailCodeAction, { step: "email", email: "", error: "" });
  return (
    <form action={run} className="space-y-3">
      <input type="hidden" name="mode" value={mode} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {state.step === "email" ? (
        <>
          <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" aria-label="Email" className="field w-full" />
          <button name="intent" value="send" className={`${mode === "add" ? "btn-ghost" : "btn-primary"} min-h-11 w-full px-4`} disabled={pending}>
            {pending ? "Sending…" : mode === "add" ? "Send code" : "Email me a code"}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm">
            We sent a 6-digit code to <b>{state.email}</b>. It works for 10 minutes.
          </p>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={7} placeholder="123456" aria-label="Code" className="field w-full text-center text-2xl tracking-[0.4em]" />
          <button name="intent" value="check" className="btn-primary min-h-11 w-full px-4" disabled={pending}>
            {pending ? "Checking…" : mode === "add" ? "Add email" : "Sign in"}
          </button>
          <input type="hidden" name="email" value={state.email} />
          <button name="intent" value="send" formNoValidate className="text-sm text-muted underline" disabled={pending}>
            Send a new code
          </button>
        </>
      )}
      {state.error ? (
        <p className="flex items-center gap-2 text-sm" role="alert">
          <Icon name="warning" size={18} /> {state.error}
        </p>
      ) : null}
    </form>
  );
}
