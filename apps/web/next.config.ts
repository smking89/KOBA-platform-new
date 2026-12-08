import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  transpilePackages: ["@kobabot/core"],
  serverExternalPackages: ["@prisma/client", "ws", "sharp", "@resvg/resvg-js"],
  outputFileTracingRoot: path.join(__dirname, "../../"),
  images: { remotePatterns: [{ protocol: "https", hostname: "cdn.discordapp.com" }] },
};

export default config;
