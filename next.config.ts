import type { NextConfig } from "next";
import { existsSync, readFileSync } from "node:fs";

const nextConfig: NextConfig = {
  devIndicators: false,
  env: {
    NEXT_PUBLIC_WEB_BUILD: existsSync("public/version.json") ? readFileSync("public/version.json", "utf8") : "",
  },
  async headers() {
    return [{ source: "/version.json", headers: [{ key: "Cache-Control", value: "no-store" }] }];
  },
  outputFileTracingIncludes: {
    "/api/lyrics/*": ["./node_modules/@nikkei/napi-sudachi/resources/**/*", "./node_modules/@nikkei/napi-sudachi-*/*.node"],
    "/api/pitch-worklet": ["./node_modules/signalsmith-stretch/SignalsmithStretch.mjs"],
  },
  serverExternalPackages: ["@nikkei/napi-sudachi", "bcryptjs", "@prisma/client"],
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
