"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";

const DRAFT = "koba-profile-draft";

/**
 * One button: it opens the file picker and uploads the picture as soon as one is chosen. Anything typed in the page
 * form but not saved yet is kept across the reload (see KeepDraft).
 */
export function PictureUpload({ action, label, accept = "image/jpeg,image/png,image/gif,image/webp" }: { action: (fd: FormData) => void | Promise<void>; label: string; accept?: string }) {
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form ref={form} action={action}>
      <input
        ref={input}
        name="file"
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
