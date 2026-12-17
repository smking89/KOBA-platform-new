import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KOBAbot Dashboard",
    short_name: "KOBAbot",
    description: "Run your Rust Console Edition server and its economy from your phone.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#e10600",
    icons: [
      { src: "/brand/k-app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/k-app-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
