"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-reads the page now and then while it's on screen, so new messages show up. */
export function LiveRefresh({ every = 5_000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, every);
    const back = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [router, every]);
  return null;
}
