import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "KOBAbot", template: "%s · KOBAbot" },
  description: "Discord bot and dashboard for Rust Console Edition servers: many shops, many currencies, easy panels.",
};

export const viewport: Viewport = {
  themeColor: "#050d22",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
