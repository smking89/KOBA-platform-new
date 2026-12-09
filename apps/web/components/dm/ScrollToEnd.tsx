"use client";
import { useEffect, useRef } from "react";

/** Keeps the newest message in view when the chat opens and when a new one arrives. */
export function ScrollToEnd({ last }: { last: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "end" });
  }, [last]);
  return <span ref={ref} aria-hidden />;
}
