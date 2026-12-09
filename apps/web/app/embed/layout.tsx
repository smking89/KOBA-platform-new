import type { Metadata } from "next";
import type { ReactNode } from "react";

/** /embed/...: KOBA's widgets for other sites (Live Map, Rankings, wipe card). Other sites may put these in an iframe. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function EmbedLayout({ children }: { children: ReactNode }) {
  return children;
}
