import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "KOBA Developers", template: "%s · KOBA Developers" },
  description: "APIs, webhooks, Login with KOBA and SDKs for Rust Console Edition tools.",
};

export default function DevLayout({ children }: { children: ReactNode }) {
  return children;
}
