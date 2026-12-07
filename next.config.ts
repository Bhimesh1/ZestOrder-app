import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image (VPS) builds a self-contained server; other hosts keep `next start`.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
};

export default nextConfig;
