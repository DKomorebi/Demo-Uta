import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["bcryptjs", "@prisma/client"],
  images: {
    unoptimized: true,
  },
};

export default function config(phase: string) {
  if (phase === "phase-production-server" && !process.env.JWT_SECRET?.trim()) {
    throw new Error("生产环境必须配置 JWT_SECRET");
  }
  return nextConfig;
}
