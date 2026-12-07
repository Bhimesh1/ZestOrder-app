import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image (VPS) builds a self-contained server; other hosts keep `next start`.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Reading PDFs on the server: load these from node_modules at runtime instead of bundling them,
  // so the standalone build ships them, including @napi-rs/canvas's native Linux binary.
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    "/*": ["./node_modules/@napi-rs/canvas*/**/*"],
    "/**/*": ["./node_modules/@napi-rs/canvas*/**/*"],
  },
};

export default nextConfig;
