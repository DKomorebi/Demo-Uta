import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["kuromoji", "bcryptjs", "@prisma/client"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
