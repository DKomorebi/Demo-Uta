import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["kuromoji", "bcryptjs", "@prisma/client"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
