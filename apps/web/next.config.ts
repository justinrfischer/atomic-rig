import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  reactStrictMode: false, // Disabled to prevent WebGL context loss from double-mounting
};

export default nextConfig;
