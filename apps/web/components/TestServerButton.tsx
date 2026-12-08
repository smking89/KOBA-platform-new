"use client";
import { useActionState } from "react";

export function TestServerButton({ action }: { action: () => Promise<string> }) {
  const [result, run, pending] = useActionState(async () => action(), "");
  return (
    <form action={run} className="flex-1">
      <button className="btn-ghost w-full text-sm" disabled={pending}>
        {pending ? "Testing…" : "Test connection"}
      </button>
      {result ? <p className={`mt-2 text-xs ${result.startsWith("Connected") ? "text-green-400" : "text-koba-red"}`}>{result}</p> : null}
    </form>
  );
}
