"use client";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** A submit button that shows it's working (and can't be pressed twice) while its form's action runs. */
export function PendingButton({ children, pending, className }: { children: ReactNode; pending: ReactNode; className?: string }) {
  const { pending: busy } = useFormStatus();
  return (
    <button className={className} disabled={busy} aria-busy={busy}>
      {busy ? pending : children}
    </button>
  );
}
