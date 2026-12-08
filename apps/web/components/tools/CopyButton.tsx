"use client";
import { useState } from "react";
import { Icon } from "../Icon";

export function CopyButton({ text, label = "Copy", className = "btn-primary" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={!text}
      className={`${className} inline-flex items-center gap-2`}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        })
      }
    >
      <Icon name={done ? "check" : "copy"} size={18} /> {done ? "Copied" : label}
    </button>
  );
}
