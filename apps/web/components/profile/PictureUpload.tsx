"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";

const DRAFT = "koba-profile-draft";

/**
 * One button: it opens the file picker and uploads the picture as soon as one is chosen. Anything typed in the page
 * form but not saved yet is kept across the reload (see KeepDraft).
 */
export function PictureUpload({ action, label, accept = "image/jpeg,image/png,image/gif,image/webp", name = "file" }: { action: (fd: FormData) => void | Promise<void>; label: string; accept?: string; name?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form ref={form} action={action}>
      <input
        ref={input}
        name={name}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={() => {
          if (!input.current?.files?.length) return;
          const page = document.getElementById("profile-form") as HTMLFormElement | null;
          if (page) sessionStorage.setItem(DRAFT, JSON.stringify([...new FormData(page).entries()].filter(([, v]) => typeof v === "string")));
          setBusy(true);
          form.current?.requestSubmit();
        }}
      />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="btn-primary w-full">
        <Icon name="upload" size={18} /> {busy ? "Checking and uploading..." : label}
      </button>
    </form>
  );
}

/** Puts back what was typed in the page form before a picture upload reloaded the page. */
export function KeepDraft() {
  useEffect(() => {
    const raw = sessionStorage.getItem(DRAFT);
    if (!raw) return;
    sessionStorage.removeItem(DRAFT);
    const page = document.getElementById("profile-form") as HTMLFormElement | null;
    if (!page) return;
    const rows = JSON.parse(raw) as [string, string][];
    for (const el of Array.from(page.elements) as HTMLInputElement[]) {
      if (!el.name || el.type === "hidden" || el.type === "submit") continue;
      if (el.type === "checkbox") el.checked = rows.some(([k]) => k === el.name);
      else {
        const row = rows.find(([k]) => k === el.name);
        if (row) el.value = row[1];
      }
    }
  }, []);
  return null;
}

/** A file field for forms with other fields: KOBA's own button and the chosen file's name, no grey browser box. */
export function FileField({ name, accept, label }: { name: string; accept: string; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  return (
    <div className="flex items-center gap-3">
      <input ref={input} name={name} type="file" accept={accept} required className="sr-only" tabIndex={-1} onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")} />
      <button type="button" onClick={() => input.current?.click()} className="btn-ghost shrink-0">
        <Icon name="upload" size={18} /> {label}
      </button>
      <span className="min-w-0 truncate text-sm text-muted">{file || "No file chosen"}</span>
    </div>
  );
}
