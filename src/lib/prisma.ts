import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

// 开发时模块会被热重载，将客户端挂到全局以复用数据库连接。
if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
