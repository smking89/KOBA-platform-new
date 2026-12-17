import type { Metadata, Viewport } from "next";
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-500.css";
import "@fontsource/roboto/latin-700.css";
import "@fontsource/chakra-petch/latin-600.css";
import "@fontsource/chakra-petch/latin-700.css";
import "@fontsource/lilita-one/latin-400.css";
import "./globals.css";

export const metadata: Metadata = {
  // Full addresses for link previews (Discord, X and others need them).
  metadataBase: new URL(process.env.WEB_URL ?? "https://koba.games"),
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
