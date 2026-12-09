"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-reads the page's data every `seconds` while it's on screen, so widgets on other sites stay current. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
