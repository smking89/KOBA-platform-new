import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  transpilePackages: ["@kobabot/core"],
  serverExternalPackages: ["@prisma/client", "ws", "sharp", "@resvg/resvg-js"],
  outputFileTracingRoot: path.join(__dirname, "../../"),
  // Public page banners can be up to 8 MB; every upload is still checked, scanned and redrawn.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  images: { remotePatterns: [{ protocol: "https", hostname: "cdn.discordapp.com" }] },
};

export default config;
