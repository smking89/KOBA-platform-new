import type { ReactNode } from "react";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export function Toggle({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    // A sliding switch: navy track, green when on (the app's "go" colour).
    <label className="flex min-h-13 cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-[#0d1433] px-4">
      <span className="text-[15px] font-medium">{label}</span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
      <span
        aria-hidden
        className="relative h-7 w-12 shrink-0 rounded-full bg-surface-2 shadow-[inset_0_1px_3px_rgb(0_0_0/0.5)] transition peer-checked:bg-linear-to-b peer-checked:from-[#4fe395] peer-checked:to-[#16a85b] peer-focus-visible:ring-2 peer-focus-visible:ring-white after:absolute after:top-0.5 after:left-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
      />
    </label>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    // The page name sits in the top bar, like the koba.games app; this keeps it for screen readers.
    <div className={`flex flex-wrap items-center justify-between gap-3 ${subtitle || action ? "mb-5" : "mb-1"}`}>
      <h2 className="sr-only">{title}</h2>
      {subtitle ? <p className="max-w-prose flex-1 text-[15px] leading-relaxed text-soft">{subtitle}</p> : null}
      {action}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card text-center text-sm text-muted">{children}</div>;
}
